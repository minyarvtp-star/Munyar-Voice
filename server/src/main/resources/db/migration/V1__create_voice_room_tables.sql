CREATE TABLE voice_rooms (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(48) NOT NULL,
    topic VARCHAR(90) NOT NULL DEFAULT '',
    room_type VARCHAR(16) NOT NULL,
    private_room BOOLEAN NOT NULL DEFAULT FALSE,
    pin_hash VARCHAR(100),
    owner_member_id VARCHAR(36) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_active TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE voice_room_members (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(64) NOT NULL REFERENCES voice_rooms(id) ON DELETE CASCADE,
    display_name VARCHAR(24) NOT NULL,
    moderator BOOLEAN NOT NULL DEFAULT FALSE,
    joined_at TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uq_voice_room_member UNIQUE (room_id, id)
);

CREATE INDEX idx_voice_rooms_public_active ON voice_rooms(private_room, last_active);
CREATE INDEX idx_voice_room_members_room ON voice_room_members(room_id);