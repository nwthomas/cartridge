; cartridge input/render test ROM for Game Boy (DMG) and Game Boy Color.
; Draws a checkerboard. Holding buttons changes the colours:
;   DMG: BGP = $E4 XOR joypad-byte   CGB: palette colour 0 = ~joypad-byte
; Pressing A plays a short beep on square channel 1 (tests the audio path) and adds 1
; to the first byte of battery-backed cartridge RAM (tests save persistence).
; joypad byte (1 = held): 7 Down, 6 Up, 5 Left, 4 Right, 3 Start, 2 Select, 1 B, 0 A
;
; Build: scripts/build-test-roms.sh (rgbfix adds the header; -C marks the GBC build)

DEF rP1   EQU $FF00
DEF rLCDC EQU $FF40
DEF rLY   EQU $FF44
DEF rBGP  EQU $FF47
DEF rBCPS EQU $FF68
DEF rBCPD EQU $FF69
DEF rNR11 EQU $FF11
DEF rNR12 EQU $FF12
DEF rNR13 EQU $FF13
DEF rNR14 EQU $FF14
DEF rNR50 EQU $FF24
DEF rNR51 EQU $FF25
DEF rNR52 EQU $FF26

SECTION "Header", ROM0[$100]
    nop
    jp Start
    ds $150 - @, 0

SECTION "Main", ROM0[$150]
Start:
    di
    ld sp, $FFFE
    ldh [hBootA], a             ; A = $11 at boot on CGB hardware

.waitVBlank:                    ; LCD may only be turned off during VBlank
    ldh a, [rLY]
    cp 144
    jr c, .waitVBlank
    xor a
    ldh [rLCDC], a

    ld hl, $8000                ; tile 0: colour 0
    ld b, 16
    xor a
.tile0:
    ld [hl+], a
    dec b
    jr nz, .tile0
    ld b, 16                    ; tile 1: colour 3
    ld a, $FF
.tile1:
    ld [hl+], a
    dec b
    jr nz, .tile1

    ld hl, $9800                ; 32x32 BG map, tile = (x XOR y) & 1
    ld d, 0
.row:
    ld e, 0
.col:
    ld a, d
    xor e
    and 1
    ld [hl+], a
    inc e
    ld a, e
    cp 32
    jr nz, .col
    inc d
    ld a, d
    cp 32
    jr nz, .row

    ld a, $E4
    ldh [rBGP], a
    ld a, %10010001             ; LCD on, tiles at $8000, BG on
    ldh [rLCDC], a

    ld a, $0A                   ; enable cartridge RAM (MBC1)
    ld [$0000], a

    ld a, $80                   ; APU on
    ldh [rNR52], a
    ld a, $77                   ; full master volume
    ldh [rNR50], a
    ld a, $FF                   ; all channels to both speakers
    ldh [rNR51], a
    ld a, $80                   ; channel 1: 50% duty
    ldh [rNR11], a
    xor a
    ldh [hPrevJoy], a

Main:
    ld a, $20                   ; select d-pad
    ldh [rP1], a
    ldh a, [rP1]
    ldh a, [rP1]
    cpl
    and $0F
    swap a
    ld b, a
    ld a, $10                   ; select buttons
    ldh [rP1], a
    ldh a, [rP1]
    ldh a, [rP1]
    ldh a, [rP1]
    ldh a, [rP1]
    cpl
    and $0F
    or b
    ld b, a                     ; b = held buttons
    ld a, $30
    ldh [rP1], a

    ldh a, [hPrevJoy]           ; c = buttons pressed since last frame
    cpl
    and b
    ld c, a
    ld a, b
    ldh [hPrevJoy], a
    bit 0, c                    ; A just pressed: beep (~1 kHz, fading out)
    jr z, .noBeep
    ld a, $F3
    ldh [rNR12], a
    ld a, $83
    ldh [rNR13], a
    ld a, $87
    ldh [rNR14], a
    ld hl, $A000                ; count A presses in save RAM
    inc [hl]
.noBeep:

.waitVBlank:
    ldh a, [rLY]
    cp 144
    jr nz, .waitVBlank

    ldh a, [hBootA]
    cp $11
    jr z, .cgb

    ld a, $E4
    xor b
    ldh [rBGP], a
    jr .endFrame

.cgb:
    ld a, $80                   ; palette 0, colour 0, auto-increment
    ldh [rBCPS], a
    ld a, b                     ; colour 0 = ~held (white when nothing held)
    cpl
    ldh [rBCPD], a
    ld a, b
    cpl
    and $7F
    ldh [rBCPD], a
    ld a, $B5                   ; colour 1
    ldh [rBCPD], a
    ld a, $56
    ldh [rBCPD], a
    ld a, $4A                   ; colour 2
    ldh [rBCPD], a
    ld a, $29
    ldh [rBCPD], a
    xor a                       ; colour 3 = navy
    ldh [rBCPD], a
    ld a, $50
    ldh [rBCPD], a

.endFrame:                      ; wait for line 144 to pass: one update per frame
    ldh a, [rLY]
    cp 144
    jr z, .endFrame
    jr Main

SECTION "HRAM", HRAM
hBootA: ds 1
hPrevJoy: ds 1
