package com.munyar.voice.rooms;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

@RestController
@RequestMapping("/api")
public class RoomController {
    public record CreateRoom(@NotBlank @Size(min=2,max=48) String name,
            @Size(max=90) String topic, @Pattern(regexp="chat|music|games") String type,
            boolean isPrivate, @Pattern(regexp="^$|[0-9]{4,8}") String pin,
            @NotBlank @Size(max=24) String displayName) {}
    public record JoinRoom(@Size(max=8) String pin,
            @NotBlank @Size(max=24) String displayName) {}
    public record LeaveRoom(@NotBlank String memberId) {}
    public record ResumeRoom(@NotBlank String memberId) {}
    public record OwnershipChange(@NotBlank String ownerMemberId,
            @NotBlank String newOwnerMemberId) {}
    public record MemberAction(@NotBlank String ownerMemberId) {}

    private final RoomService service;
    public RoomController(RoomService service) { this.service=service; }

    @GetMapping("/health")
    public Map<String,Object> health() {
        return Map.of("ok",true,"service","MUNYAR VOICE JAVA API","engine","Jitsi self-hosted");
    }
    @GetMapping("/rooms") public List<RoomService.RoomView> rooms() { return service.list(); }

    @PostMapping("/rooms") @ResponseStatus(HttpStatus.CREATED)
    public RoomService.JoinResult create(@Valid @RequestBody CreateRoom r) {
        if(r.isPrivate() && (r.pin()==null || !r.pin().matches("[0-9]{4,8}")))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"رمز الغرفة الخاصة يجب أن يكون من 4 إلى 8 أرقام.");
        return service.create(r.name().trim(),r.topic()==null?"":r.topic().trim(),
                r.type()==null?"chat":r.type(),r.isPrivate(),r.pin(),r.displayName().trim());
    }

    @PostMapping("/rooms/{id}/join")
    public RoomService.JoinResult join(@PathVariable String id,@Valid @RequestBody JoinRoom r) {
        try { return service.join(id,r.pin(),r.displayName().trim()); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
        catch(IllegalStateException e) { throw new ResponseStatusException(HttpStatus.CONFLICT,e.getMessage()); }
    }
    @PostMapping("/rooms/{id}/resume")
    public RoomService.JoinResult resume(@PathVariable String id,@Valid @RequestBody ResumeRoom r) {
        try { return service.resume(id,r.memberId()); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
    }
    @PostMapping("/rooms/{id}/heartbeat")
    public RoomService.RoomView heartbeat(@PathVariable String id,@Valid @RequestBody ResumeRoom r) {
        try { return service.heartbeat(id,r.memberId()); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
    }
    @PostMapping("/rooms/{id}/leave") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void leave(@PathVariable String id,@Valid @RequestBody LeaveRoom r) {
        try { service.leave(id,r.memberId()); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
    }

    @PostMapping("/rooms/{id}/members")
    public List<RoomService.MemberView> members(@PathVariable String id,@Valid @RequestBody ResumeRoom r) {
        try { return service.members(id,r.memberId()); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
    }

    @PostMapping("/rooms/{id}/ownership")
    public RoomService.RoomView transferOwnership(@PathVariable String id,
            @Valid @RequestBody OwnershipChange request) {
        try { return service.transferOwnership(id,request.ownerMemberId(),request.newOwnerMemberId()); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
    }

    @DeleteMapping("/rooms/{id}/members/{memberId}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void kick(@PathVariable String id,@PathVariable String memberId,
                     @Valid @RequestBody MemberAction request) {
        try { service.kick(id,request.ownerMemberId(),memberId); }
        catch(NoSuchElementException e) { throw new ResponseStatusException(HttpStatus.NOT_FOUND,e.getMessage()); }
        catch(SecurityException e) { throw new ResponseStatusException(HttpStatus.FORBIDDEN,e.getMessage()); }
        catch(IllegalArgumentException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST,e.getMessage()); }
    }
}