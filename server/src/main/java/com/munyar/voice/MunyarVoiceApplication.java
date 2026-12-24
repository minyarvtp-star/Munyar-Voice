package com.munyar.voice;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
@SpringBootApplication
@EnableScheduling
public class MunyarVoiceApplication {
 public static void main(String[] args) { SpringApplication.run(MunyarVoiceApplication.class, args); }
}