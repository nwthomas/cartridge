@ cartridge input/render test ROM for Game Boy Advance.
@ Mode 3 bitmap: horizontal bands 8 px tall, alternating navy and a "key colour".
@ The key colour is white with nothing held and changes per button (A..L, 10 bits).
@
@ Build: scripts/build-test-roms.sh (llvm-mc + llvm-objcopy; no devkitARM needed)

    .syntax unified
    .arm
    .text

_start:
    b main                          @ 0x00: entry branch (byte 3 = 0xEA)
    .space 0xA0 - 4, 0              @ logo area left empty (not needed by emulators)
    .ascii "GKINPUTTEST "           @ 0xA0: title (12 bytes)
    .ascii "GKTE"                   @ 0xAC: game code
    .ascii "00"                     @ 0xB0: maker code
    .byte 0x96                      @ 0xB2: fixed value
    .space 0xC0 - 0xB3, 0

main:
    mov r0, #0x04000000             @ I/O base
    ldr r1, =0x0403                 @ DISPCNT: mode 3, BG2 on
    strh r1, [r0]
    ldr r3, =0x04000130             @ KEYINPUT (0 = held)
    ldr r6, =2731                   @ spreads each button to a distinct colour
    ldr r7, =0x7FFF
    ldr r8, =0x50005000             @ two navy pixels

frame:
1:  ldrh r2, [r0, #6]               @ wait for VCOUNT == 160 (start of VBlank)
    cmp r2, #160
    bne 1b

    ldrh r4, [r3]
    mvn r4, r4
    ldr r5, =0x3FF
    and r4, r4, r5                  @ r4 = held buttons
    mul r5, r4, r6
    and r5, r5, r7
    eor r5, r5, r7                  @ key colour
    orr r5, r5, r5, lsl #16

    mov r9, #0x06000000             @ VRAM
    mov r10, #0                     @ y
2:  tst r10, #8
    moveq r11, r5
    movne r11, r8
    mov r12, #120                   @ 240 px / 2 per word
3:  str r11, [r9], #4
    subs r12, r12, #1
    bne 3b
    add r10, r10, #1
    cmp r10, #160
    bne 2b
    b frame

    .ltorg
