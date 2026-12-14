# FriendsPad configurator 1.56.0 and firmware 1.53.0

[Download the current firmware and offline configurator](https://github.com/EithanTuy/friendspad-firmware/releases/latest) · [Flash instructions](START-HERE.txt) · [Compatibility](COMPATIBILITY.md)

![FriendsPad offline configurator showing the Spiral case](FriendsPad-preview.png)

This kit targets the two-key FriendsPad PCB5 carrier with a Seeed Studio XIAO RA4M1. Open [FriendsPad.html](FriendsPad.html) from an extracted folder. It works offline. [START-HERE.txt](START-HERE.txt) covers the first flash and calibration, and [COMPATIBILITY.md](COMPATIBILITY.md) lists the SayoDevice features available on this board and the verification limits.

## Share a sequence without sharing the pad profile

In **Sequences & text**, open **Sequence backup** and choose **Export sequence**. The file contains the current editor draft, its name, and the sequences it jumps to. It carries no key assignments, Hall calibration, or vault entries.

On the receiving pad, select a destination slot and open the backup. Review the slots listed below **Sequence backup**, then choose **Apply sequence**. The importer uses free or matching slots for dependencies and updates sequence jumps to match. Scripts that read lookup tables keep their original slot addresses and bring along the ROM images they can access. Assign the main slot to a key and save to the pad when ready. [SayoDevice script editor reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script_edit.md)

## Name saved sequences

Enter a name under **Sequences & text**, then choose **Save to pad**. Names appear in sequence and binding menus and in exported FriendsPad profiles. A blank name uses the slot number. Names can use up to 24 UTF-8 bytes. Importing a named Sayo JSON script or SAYOBAK script carries its name into the slot when you apply it. Longer imported names fit the limit at a whole character. Firmware 1.33 stores the names with the saved profile. [SayoDevice script editor reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script_edit.md)

## Build a sequence with the command editor

In **Sequences & text**, expand **Command editor** and choose a command type. Set its operands, then insert it before or after the selected row. Select one row to update it, or select several to move, copy, or delete them. **Press and release** and **Gamepad tap** insert two commands in one step.

The command list edits the same draft as the text field. Inserting, moving, or deleting rows keeps numbered jumps aimed at their original commands. To delete a jump’s destination, update or remove the referring jump first. **Paste** accepts copied rows and FriendsPad command text. Jumps in text being pasted use the pasted block’s row numbers. Select **Apply sequence** when the draft is ready. [SayoDevice script editor reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script_edit.md)

## Record keyboard and mouse input

In **Sequences & text**, select **Record input**. Type in the capture area to record up to six simultaneous keys plus modifiers. Move, click, drag, or scroll vertically in the same area to capture mouse input. Choose **Stop recording** or press Escape, review the timed commands, then choose **Apply sequence**. A sequence can hold 96 steps, so pointer-heavy recordings work best in short segments. Playback uses the host’s mouse settings and the pad’s configured HID collections.

## Test a draft sequence on the pad

Connect a pad running firmware 1.31 or later. In **Sequences & text**, enter or import a sequence, select the test key and layer, then choose **Test on pad**. The pad starts sending the script’s USB input after two seconds so you can focus the target window. Hold the selected Hall key for a momentary sequence. When that key and layer bind the same parameterized sequence, the test uses the binding’s four parameter bytes.

Choose **Stop test** to release held inputs, or wait for the sequence to finish. The pad also ends the test if the editing connection closes or expires. Test uses a temporary upload. To keep a sequence, choose **Apply sequence**, assign the binding you want, then **Save to pad**. [SayoDevice script editor reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script_edit.md)

## Control the RGB LED from a script

Enter `LED_COL 18 52 86` in Sayo source to show RGB `#123456` on the onboard LED. The script initially selects the key that started it. Use `LED_CTRL 0` or `LED_CTRL 1` to select a key explicitly. Both target the same LED on PCB5. `LED_CTRL 255` releases the script color. Use a delay after changing color so the LED has time to display it. The `SELECTED_LED`, `SELECTED_LED_COL` and `ALL_LED_COL` registers also work with register instructions. The most recent writer controls the LED until it releases it or stops. The saved lighting effect then resumes, and the brightness setting applies throughout. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Type a register value

Use `PRINT_REG R0` in Sayo source, JSON, BIN, or SAYOBAK, or enter `print-reg R0` in the sequence editor. FriendsPad samples the register once and types its unsigned decimal value into the focused field using US keyboard digits. For signed 32-bit values, use `print-signed R0` in the sequence editor. The operation waits for each key press and release to reach the USB endpoint. Subsequent instructions run after the final release, and the keyboard is reserved for the active value while it prints. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Start and stop sequences by key

In **Advanced keys**, assign a sequence or parameterized sequence to the key you want to start. In **Sequences & text**, choose **Start a key’s sequence** or **Stop a key’s sequences** under **Flow and USB reports**. The target can be both keys, the left key, or the right key. In imported Sayo scripts, these are `START` and `STOP` with IDs 0, 1, and 2 respectively. Source, JSON, binary, and SAYOBAK imports use the same instructions. Firmware 1.39 or later runs them. [SayoDevice script instruction table](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

`START` starts an idle sequence binding on the active layer, using its configured parameters. It leaves the physical key state and press count alone. A momentary binding still uses the target switch’s physical state. `STOP` releases the target’s script outputs, including its child threads and sequences started by Dynamic Keystrokes or timed actions. A script can stop itself. **Test sequence** uses the draft bindings and keeps testing while a sequence started by the draft is running.

## Tune switch travel in millimeters

In **Key parameters**, select a switch, enter its **Total travel (mm)**, and choose **Millimeters (full travel)** under **Tuning units**. Set actuation and rapid-trigger distances from 0.001 mm through the calibrated span. Enter an explicit fixed release below actuation, or clear the field for automatic release. **Advanced keys** shows the top deadzone and rapid-trigger window in millimeters. **Link tuning** copies distances to the other switch within its own total travel.

Firmware 1.43 or later stores full-travel thresholds in 0.001 mm increments. Measured depth is an estimate based on linear calibration between the released and fully pressed endpoints. Sensor resolution, filtering, and switch motion determine the smallest movement the pad can detect. **Millimeters (legacy limits)** retains the earlier 0.1%-of-span settings and works on firmware 1.38 or later. Choose **Percent** for whole-percent settings and selectable response curves. When changing modes, the configurator converts the current settings to the chosen mode’s bounds.

## Read physical Hall travel from a script

Set **Total switch travel (mm)** for each switch under **Advanced keys**, then calibrate its released and fully pressed endpoints. The scale accepts 0.500 to 8.000 mm. Importing Hall tuning from a SAYOBAK fills in the source switch travel for each selected key. The physical scale is saved in FriendsPad profiles and on the pad. The **Test** tab displays the estimated depth in millimeters.

`MOV R0 HE_KEY_LV` reads the triggering key’s depth in micrometers. `MOV8 HE_KEY_LV 0` queries the left key, and `MOV8 HE_KEY_LV 1` queries the right key. Follow either write with `POP R0` to read the result. Clearing a travel value, querying an unavailable sensor, or selecting an out-of-range key returns zero. The estimate interpolates the calibrated ADC span using the entered travel. In percent mode, the response curve shapes key behavior independently of this reading. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Change layers and keyboard locks from a script

Read `SYS_KEY_LAY` to get the active layer. Write `0` for Layer 1 or `1` for Layer 2. A key configured to hold a layer takes priority while it is down. New switch presses use the selected layer, and a switch that is already held keeps the action it started with. To make a script hold a layer temporarily, save the current register value, select the alternate layer, use `WAIT_IF_PRESS` to wait for release, and restore the saved value.

`SYS_KBLED` and its alias `SYS_KB_LED` use a three-bit mask for Num Lock, Caps Lock and Scroll Lock, in that order. A write requests the new mask. FriendsPad sends the necessary lock-key presses and releases, waits for the host’s LED reports, and resumes scripts after confirmation or timeout. The keyboard reports during the update are dedicated to the lock keys. Read the register after the write to check the host’s reported state. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Read data from a script

`SCRIPT_ADDR` returns the start of the currently running script’s read-only byte image. `DPTR` is an alias for `R4`. Add a byte offset to the base and read `*DPTR` to get one byte. Across `JMP_TO_SCRIPT`, a pointer saved in `R4` can still address the calling script, and reading `SCRIPT_ADDR` again gives the destination’s base.

### Parallel scripts

Firmware 1.36 supports the byte-address form of Sayo `NEW_THREAD` in source, JSON, BIN, and SAYOBAK imports. The first operand selects child ID 0–3. The second register supplies a marked script byte address. The third register packs the child’s `V0`–`V3` values in order from the least significant byte. The editor’s **Start parallel script** command inserts the parameter load and the start instruction together.

Children keep their own registers and held outputs and share script globals. A child can start another child. Restarting a child ID replaces that child and releases its held outputs. Ending the parent stops its children and releases allocations owned by the running script group. FriendsPad can run up to eight child threads across active scripts. The key-mode target form of `NEW_THREAD` remains unsupported. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

This Sayo script starts a child at byte 15. The child taps B using the value passed in `V0`, while the parent waits 90 ms.

```text
MODE_JOG
MOV16 R0 15
MOV8 R1 5
NEW_THREAD 0 R0 R1
SLEEP 90
EXIT
PRESS_GK_VAL V0
SLEEP 32
RELEASE_GK_VAL V0
EXIT
```

JSON, BIN and SAYOBAK preserve original instruction bytes, and BIN and SAYOBAK also preserve tables after `END`. Linked imports keep the images for the whole chain. The editor shows preserved images as `.ROM` lines in the import source. Keep those lines to retain the original image while editing the executable. Hand-written source with no `.ROM` lines assembles a byte image from the supported instructions. A line such as `.ROM 0x200 00040500` supplies the four bytes starting at offset `0x200`.

Each program and its nonzero byte ranges share the slot’s 96 steps. Zeros can be omitted from storage. Reads from unpopulated offsets or outside the four script images return zero. A ROM address refers to a FriendsPad script image. Configuration data and arbitrary device memory have no address in it. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Send or wait for HID reports in a script

Import `UPDATE` and `WHILE_UPDATE` from script source, JSON, BIN, or SAYOBAK. The sequence editor displays them as `update` and `wait-update`. `update` captures and queues a report for each enabled HID collection, even when its state is unchanged. The sequence yields for the capture and can continue while the packet batch is in flight. A later `update` waits for room before it captures another batch.

`wait-update` waits until earlier reports and any changed output at that step have drained through the USB endpoint. For example, use `PRESS_GK hidkey_A`, `WHILE_UPDATE`, `RELEASE_GK hidkey_A`, and `WHILE_UPDATE` to send both edges without estimating a sleep duration. The pad honors its configured report interval and skips disabled USB collections. Host applications process keystrokes independently of the USB transfer. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Import scripts that jump to another script

Open the SAYOBAK in **Sequences & text**, choose the starting script and a destination slot, and select **Translate script**. The preview lists the slots for the whole chain. **Apply sequence** stages them together. Assign the starting sequence to a key and save the profile. Importing a key binding under **Profiles & backup** assigns the starting sequence automatically, including scripts used in supported DKS and timed actions.

The importer resolves the instruction’s byte operand against the backup’s zero-based script IDs and rewrites it to the actual FriendsPad slot. Each reachable script needs one of the four sequence slots. Imports can reuse matching sequences. A missing destination or insufficient room leaves the draft unchanged. For stand-alone imports, `JMP_TO_SCRIPT 0` targets FriendsPad slot 1, up through `JMP_TO_SCRIPT 3` for slot 4. The editable sequence command uses one-based numbers, such as `jump-sequence 2`.

A transfer starts the destination at its beginning and keeps the running player’s registers, arguments, carry flag, allocated memory, and held controls. The starting binding still governs retrigger and release behavior. A linked sequence that executes `RET` can return to the slot that put its address on the stack. All linked sequences remain subject to the same instruction budget and normal key release handling. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Import scripts that jump to a register address

**Sequences & text** translates `JFA`, `JFB`, `JFG`, `JFL`, `JFC`, `JFNC`, `JFZ`, `JFNZ`, `DJFNZ`, and `CJFNE` from source, script JSON, raw BIN, and V1.0 SAYOBAK. `MOV_PC2REG` saves the next instruction’s byte offset from the beginning of that script. The importer preserves those offsets when an instruction expands into several FriendsPad steps. `JFA`, `JFB`, `JFG`, and `JFL` compare unsigned values. `CJFNE` updates carry if its operands differ.

A register jump can target an instruction boundary in the same script. An invalid target stops the sequence, releases its held inputs, and frees its allocations. Each byte-address marker counts toward the 96-step limit for its slot. Keep the `.pc_` lines when editing an imported script, or import hand-written source to let the translator calculate the offsets. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Import scripts with signed branches or random waits

**Sequences & text** translates Sayo `JA` and `JG` as signed greater-than jumps, and `JB` and `JL` as signed less-than jumps. Each jumps to a label and preserves the carry flag. The translator also supports `SLEEP_X256_VAL` and the immediate and register forms of `SLEEP_RAND`, including their documented multipliers.

A random delay samples once when the instruction begins. A positive bound produces a wait of 1 ms through that bound, inclusive. A zero bound produces no wait. Scaled delays are capped at 2,147,483,647 ms for timer rollover. Read `RANDOM` for a pseudorandom 32-bit value or write a seed for repeatable runs on FriendsPad. [SayoDevice script documentation](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Import scripts that use memory

**Sequences & text** imports Sayo source, script JSON, raw script BIN, and scripts in V1.0 SAYOBAK files. The translator supports `MALLOC` and `FREE`, and translates `*R0` through `*R7` plus their `_16B` and `_32B` variants. The widths read and write little-endian values. Use a 32-bit register to keep an allocation address.

Scripts share a 384-byte RAM pool with up to 12 live allocations. Allocation returns zero when space is unavailable. Each block starts zeroed and is freed when its owning script ends or is cancelled. Dereferencing an invalid address or crossing a block boundary reads zero and ignores writes. [SayoDevice script documentation](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## The three cases

| Case | OLED signature | Starting bindings |
| --- | --- | --- |
| Spiral | TMA | Z / X |
| Brutal | REBARY | Space / Up |
| Vector | ETWI_ | Z / X |

The case selector changes the layout colors and default screen signature. The case profiles in [profiles](profiles/) also set both bindings, actuation and rapid trigger. Export a JSON backup from Profiles & backup. An advanced backup can also contain macros, captions and the OLED bitmap. Each board keeps its own sensor calibration.

## Set an ordered key action

Choose a switch and layer in **Advanced keys**. Each action runs directly from its binding and leaves the sequence slots available for other macros.

- **Two-step key** sends one shortcut on press and a second on release. Modifiers lead each shortcut by 20 ms and each key stays down for 30 ms. The pad queues rapid taps while finishing the current pair.
- **Timed shortcut** follows Sayo’s Default mode. Modifiers lead a regular key by 20 ms, and the key stays down for at least 20 ms and until release. Rapid re-presses queue with a release between reports. Select **Key or shortcut** for immediate chords. Timed shortcuts require firmware 1.34 or later. [SayoDevice key modes](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md)
- **A+B+C+D** presses up to four keys in order, then releases them together.
- **Loop keys** cycles up to three keys while held. The interval field uses the Sayo backup’s 6 ms units. The pad allows at least two USB report periods for each press and release.
- **Shortcut ×3** sends up to three keys in order with a shared modifier mask.

**Hold a layer** temporarily selects either onboard layer. **Select a layer** keeps the chosen layer after release. The backup picker restores compatible Sayo FN and SW bindings for the pad’s two layers, plus media tap/hold and Num Lock, Caps Lock, or Scroll Lock shortcuts. It maps the six joystick axes by name and restores centered mouse travel, including the wheel. [SayoDevice key bindings](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md)

## Restore a Sayo screen picture

Open a V1.0 `.sayobak` file under **Profiles & backup** and choose a picture from **Screen pictures**. FriendsPad reads raw RGB565 and palette-compressed picture banks. The monochrome preview fits the image inside the 128 × 64 OLED area while keeping its aspect ratio. Use **Threshold** and **Invert image** to adjust which pixels light up.

Use **Play preview** to check an animated picture before importing it. **Apply animation to OLED** converts all frames into a monochrome loop. **Apply frame to OLED** stages the selected frame as a still picture. Both choices open **OLED & dial**. Choose **Save** to store the asset on the keypad, or export the profile to share it.

An animation has 2–255 frames and must compress into the pad’s 1,024-byte OLED asset. Try a smaller **Display size** for a large animation. The pad uses each frame’s saved hold time with a 64 ms minimum and finishes transmitting a frame before showing the next. Changing the layout away from **Animation and caption** keeps the first frame as a still bitmap.

## Restore a SayoDevice backup

Open **Profiles & backup → Import Sayo backup** and choose a SayoDevice V1.0 `.sayobak` file. Select the source key and layer for each FriendsPad switch, then choose the destination FriendsPad layer. The Sayo list uses layer 0 for its first layer. **Apply bindings** opens the staged actions in **Advanced keys** for review before you save to the pad.

Supported sources include Default timed shortcuts, immediate keyboard chords, keyboard tap/hold and toggles, the Num Lock layer, relative mouse actions, compatible media controls, gamepad buttons and axes, ASCII text, and script bindings with their four parameter bytes. Text and script bindings use assets stored in the same backup. The importer reuses identical sequences or uses empty slots, and reports when the chosen bindings need more free slots. Review the USB functions called for by the restored actions in **Lighting & USB**. [SayoDevice key modes](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md)

Use **Hall tuning** to choose a source key for each switch. **Keep millimeter tuning** retains the backup’s switch travel, exact thresholds, and explicit 0 mm release in firmware 1.43 or later. Clear it for whole-percent conversion. A ranged backup selects **Sayo range** and transfers both range bounds on firmware 1.42 or later. A Global RT import keeps fixed release separate from the top deadzone and converts the 16 kHz RT Match count to milliseconds. When connected to older firmware, the preview shows the supported range mode and adjusted distances. **Apply Hall tuning** opens **Key parameters** for review. [SayoDevice Hall configuration](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_CFG.md)

## Sayo range

In **Key parameters**, turn on **Rapid trigger** and choose **Sayo range**. Set the window under **Advanced keys → Hall response**. The first press can trigger after moving the RT re-press distance inside that window. Fixed actuation applies when its point is outside the window. Movement beyond either edge contributes zero to the relative distances. Returning to fixed release or the top deadzone releases the key and resets its tracking. A zero-width window uses fixed actuation and release. **Classic range** is the mode used by earlier FriendsPad profiles. [SayoDevice Hall configuration](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_CFG.md)

## Global rapid trigger

In **Key parameters**, turn on **Rapid trigger** and choose **Global** for the selected key. The first press must reach **Actuation point**. Release and re-press then use relative travel until the switch returns to **Fixed release** or the top deadzone. At that point the next press must reach actuation again. Global mode keeps release distance at least as large as re-press distance. Both percent and millimeter settings support Global mode on firmware 1.40 or later. [SayoDevice Global RT](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_CFG.md#global-rtfull-stroke)

## Adjust Hall multi-sampling

Choose a switch in **Advanced keys → Hall response** and set **Multi-sampling** to 1–40 on firmware 1.41 or later. Each switch uses its own sample count. The nominal interval is 62.5 µs per raw ADC scan, so 10 samples target a 0.625 ms window. Larger counts average more readings before applying the trigger thresholds. Set 0 for standard single-sample readings on the nominal 250 µs schedule. **ADC smoothing** can be adjusted independently. [SayoDevice multi-sampling](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_CFG.md#multi-sampling)

FriendsPad measures both Hall channels and the dial in a single RA4M1 ADC scan. The firmware services ADC scans, the display, and USB cooperatively. Scan and report timings vary with that work, and USB reports use the configured USB interval. [Renesas ADC reference](https://renesas.github.io/fsp/group___a_d_c.html)

## Set RT Match

**RT Match (ms)** under **Advanced keys → Hall response** sets the bottom-out rebound filter from 0 to 8 ms. It applies in Global mode and when **Range** covers the full stroke. After the switch leaves the last 1% of calibrated travel, the timer holds its pressed state temporarily and uses the depth at expiry as the new rapid-trigger reference. The top deadzone can release the key immediately. Global mode also releases immediately at its fixed release point. The RA4M1 evaluates the timer on its nominal 250 µs Hall scan. [SayoDevice RT Match](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_CFG.md#rt-match)

## Set dynamic keystrokes

In **Advanced keys**, select a switch and layer, then choose **Dynamic keystrokes**. Set shallow and deep positions in 0.1% increments and choose up to four outputs. Use **Hold** to begin a held output, **Keep held** to carry it across a position, **Release** to end it, or **Tap** for a 24 ms pulse. The shallow return ends all held outputs. Dynamic keystrokes use the selected Hall response curve and independent travel crossings. SOCD applies when both keys use ordinary actions.

- **Keyboard** accepts up to three keys and their modifiers per row. The USB report carries up to six simultaneous non-modifier keys.
- **Media control and gamepad button** use the USB functions enabled in **Lighting & USB**.
- **Relative mouse** uses a button mask and signed X, Y and wheel increments. Positive Y moves up. Held motion repeats every 50 ms.
- **Sequence** starts the selected slot with its own V0–V3 parameters. A momentary sequence follows the row’s held state, and a once sequence runs to completion.
- **Device control** runs an on-pad command once when the row reaches a Tap or Hold crossing.

In a Sayo backup, mapped DKS bindings appear alongside other bindings in **Profiles & backup**. Import converts travel positions using the source key’s saved travel and restores supported keyboard, mouse, media, controller, device control, text and script rows. Repeated media controls and saved scripts use FriendsPad sequence slots. The importer reuses identical sequences or uses empty slots. A backup reports unavailable device commands and script instructions in its binding list. [SayoDevice advanced keys](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_ADV.md)

## Set Multi-Tap or Toggle Key

Select the switch and layer in **Advanced keys**, then choose **Multi-Tap (MT)** or **Toggle Key (TK)**. Both use a hold threshold from 0 to 2,550 ms in 10 ms steps. At zero, the hold action starts immediately.

- **Multi-Tap** sends the short action on release if the press ended before the threshold. Keyboard and other held inputs pulse for 24 ms. At the threshold the long action begins and follows the press until release. Each branch can have its own output.
- **Toggle Key** latches or releases the configured action on a short tap. A long press activates it until physical release when the latch is off. A long press leaves an existing latch on. A latch survives layer switching for the play session. It clears when the pad returns to configuration or USB restarts.

Each branch supports a keyboard chord, relative mouse, media, gamepad button, sequence with parameters or device command. A sequence follows its configured playback mode. Device commands run on activation. Restore compatible MT and TK bindings from a V1.0 Sayo backup under **Profiles & backup**. Saved thresholds import in their original 10 ms units. Both modes use physical presses, like Dynamic Keystrokes, so SOCD cannot turn an overlap into a false tap. [SayoDevice MT and TK](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_ADV.md#mt-multi-tap)

## Use on-pad controls

In **Advanced keys**, choose **Device control** for either switch on either layer. Assign **Toggle SOCD** to switch between the saved SOCD policy and independent key presses. Set a policy in **Hall response** first so the toggle has two behaviors to switch between. LED commands turn the onboard pixel on or off, change brightness or breathing speed, or cycle through its four effects. These commands affect the play session. Reopening configuration or power cycling restores the saved profile. Sayo backup import recognizes the supported LED and SOCD commands. [SayoDevice SOCD switch](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_ADV.md#socd-switch)

## Calibrate and tune on the OLED

With firmware 1.46 or later, start with the knob at an end stop. Plug in USB, then turn the knob fully to the other stop and back within six seconds. The OLED menu pauses keyboard, mouse, gamepad, and volume output. When the pad is calibrated, the knob selects items, **K2** confirms, and **K1** goes back.

For first-time calibration, follow the OLED prompts. Turn the knob to the low stop and release both keys. When prompted, turn to the high stop and hold both switches fully down without forcing them. Each capture starts after two seconds. Turn to the low stop and release both keys to save. For later recalibration, choose **Calibrate** and select both switches or one. Center the knob and press K1 to cancel a recalibration. Use **Save and play** to keep an updated calibration.

**Key tuning** edits actuation, fixed release, re-press, release distance, deadzone, window bounds, and rapid-trigger mode for either switch. An editor shows its saved value until you move the knob. Use K2 to keep the value in the draft, then choose **Save and play** to write it. **RT test** shows the actual travel and trigger state without sending input. Turn the knob to leave the test.

On firmware 1.48 or later, select a switch in **Key tuning**, set **Total travel** from 0.50 to 8.00 mm, and select **Millimeters** under **Tuning units**. The menu stores thresholds in 0.001 mm steps. **Legacy millimeters** uses 0.1% steps displayed in millimeters. The low knob stop in the travel editor clears the travel and switches that key to **Percent**. Both millimeter modes estimate position from the calibrated Hall signal. Changing units or travel leaves the measured sensor endpoints intact.

In **Millimeters**, resizing travel keeps the saved distances and moves RT end if it was set to the old full travel. Shortening the travel requires every saved point to fit. In the fixed-release editor, the low stop selects **Auto** and turning slightly above that stop selects explicit **0 mm**. Switching an explicit zero to a legacy unit uses the smallest available fixed release.

**Device options** edits the minimum USB report interval, release delay, and OLED contrast. The menu stages image clearing or profile defaults and can enter the stock DFU bootloader. **Discard and play** or connecting the browser configurator restores the saved profile. Restoring defaults preserves the sensor endpoints and tap counts. [SayoDevice calibration and tuning menu](https://raw.githubusercontent.com/Sayobot/SayoDevice_manual/main/docs/en/docs/std/built_in_menu/key.md)

### Lifetime tap counts

Firmware 1.47 or later shows each key's lifetime total in **Tap counts** on the OLED, in the OLED **Counts** layout and tap-count overlays, and in **Device → Lifetime taps** in the configurator. Each physical Hall actuation during play counts for that key. The test meter and script press counters still show session activity.

Use **Clear counts** on the OLED or in the configurator and confirm the reset. The pad clears both lifetime totals while preserving calibration, bindings, and the current script counters. Lifetime totals stay on the device when you save, restore defaults, or import a profile.

The pad checkpoints counts after quiet periods to avoid programming or erasing flash during play. A power cut can drop taps made since the last checkpoint. Counts use a separate journal from calibration and profiles. [SayoDevice key counts](https://raw.githubusercontent.com/Sayobot/SayoDevice_manual/main/docs/en/docs/std/built_in_menu/device.md) · [RA4M1 data flash specifications](https://www.renesas.com/en/document/dst/ra4m1-group-datasheet?language=en#page=113)

## Set or import an SOCD pair

Under **Advanced keys**, the **Default SOCD mode** applies to layers set to **Use default**. Choose **SOCD for the edited layer** to give that layer its own policy. **Allow both near bottom-out** overlays the selected policy when both switches reach their respective bottom windows. Each window is a percentage of the calibrated sensor span before the response curve. Older profiles use the existing default policy on both layers.

Open a Sayo backup under **Profiles & backup** and choose a **Source pair** and **Destination layer**. **Swap left and right** reverses both key assignments and absolute priority. **Apply SOCD pair** stages the two bindings and the policy together. When a Sayo backup enables the bottom-out exception, FriendsPad converts the documented 0.05 mm window using each key’s saved travel. The preview identifies any missing travel and shows a 2% default for that key. Save the pair to a pad running firmware 1.16 or later. [SayoDevice SOCD modes](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/HE_ADV.md#socd)

If the backup contains **Device options**, preview the media, relative mouse, gamepad, absolute pointer and Windows Dial switches, the 500 ms startup delay, the onboard RGB LED toggle, the AZERTY setting, the release delay, and the screen area. **Apply device options** stages those settings and opens **Lighting & USB**. Save to the pad and reconnect USB to activate changes to the USB functions and startup timing. When the backup enables lighting, FriendsPad keeps its current effect or uses Steady if its LED was off. Sayo gamepad and joystick switches feed a single FriendsPad gamepad collection. The preview shows the source polling rate when available. FriendsPad uses 1,000 Hz USB polling and keeps its own minimum report interval. [SayoDevice device options](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/device_option.md)

## Set release delay

In **Lighting & USB**, set **Release delay (ms)** to give a switch 0–255 ms after its release before it can press again. Each switch has its own timer. A release takes effect immediately. A new press held through the delay can register when the timer expires. This applies to fixed actuation, rapid trigger, and the start of each Dynamic Keystrokes cycle. A delay of 0 preserves unrestricted retriggering. Firmware 1.44 or later saves the value and restores it from supported SAYOBAK device options. [SayoDevice release delay](https://raw.githubusercontent.com/Sayobot/SayoDevice_manual/main/docs/en/docs/std/web_hid/device_option.md)

## Firmware files

- FriendsPad-RA4M1.bin is linked at 0x4000 for the official XIAO RA4M1 DFU bootloader. The .sha256 file and the Firmware tab show its hash.
- **Restart into DFU** uses the XIAO serial port at 1,200 baud to request the stock bootloader. It works from Chrome, Edge, and the Firefox launcher. Choose **XIAO bootloader** afterward to select the DFU device and confirm the write. Hold BOOT while reconnecting if the sketch has no usable serial port. [Seeed XIAO RA4M1 setup guide](https://wiki.seeedstudio.com/getting_started_xiao_ra4m1/), [Renesas core serial reset](https://github.com/arduino/ArduinoCore-renesas/blob/main/cores/arduino/usb/SerialUSB.cpp)
- The WebUSB flash button in Chrome and Edge filters for the stock DFU identity 2886:8049, then writes and reads back the binary. Bootloader code and calibration pages are outside the write path.
- After the readback matches byte for byte, both the WebUSB flasher and the Firefox launcher ask the stock bootloader to restart. Choose **Connect pad** when the serial port returns. If the board stays in DFU mode after verification, unplug it and reconnect with BOOT released. [TinyUSB DFU documentation](https://docs.tinyusb.org/en/latest/reference/class/dfu.html)
- Flash-FriendsPad.cmd checks the binary and uploader. The helper can download its standalone dfu-util package on Windows. It needs system USB access to the same bootloader.
- Open-FriendsPad-Firefox.cmd opens the same app over a temporary loopback service. The command is in the full release and in the **Windows flash kit** available from the standalone HTML's **Firmware** tab. The service uses a verified standalone dfu-util to write and read back the bundled image. It uses an existing Node.js 22+ runtime or can fetch a checksum-pinned portable runtime. Its write operation requires a fresh, confirmed selection of one device in the code-flash interface. The service binds to 127.0.0.1 only and accepts requests with its current session token.
- The configurator talks to the application USB identity 2886:0049 through the browser's port picker. Firefox 151+ supports the Web Serial runtime protocol. Its stock WebUSB capability is separate from Web Serial.

## Password and OTP vault

The vault uses a separate encrypted JSON file. It derives an AES-256-GCM key from the passphrase with PBKDF2-HMAC-SHA256 and a fresh salt, and uses a fresh 96-bit nonce for each export. TOTP follows RFC 6238 with SHA-1, SHA-256 or SHA-512. The browser clock determines which code appears. Keep track of the passphrase because it is required to open the file. [PBKDF2 guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams), [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238.html)

For one-shot typing, choose a saved entry, a physical key, and the keyboard layout used by the target computer. Choose **Arm one physical press**, resume playing, focus the target field and use the selected key once. On Windows, an address works from a focused browser through Ctrl+L, the HTTPS address and Enter. The pad holds the queued strokes in RAM. It clears them when a shot finishes, expires, or is cancelled or disconnected. The vault and keypad profile exports are separate. The page holds decrypted values in memory while the vault is unlocked.

For Sayo-style **One-key Web**, select a saved HTTPS address and choose **Windows default browser** under **Open from the keypad**. This requires firmware 1.51 or later. Arm it, choose **Play & disconnect**, and press the selected key on an unlocked Windows desktop. The keypad sends Win+R, waits 500 ms, replaces any selected text, enters the link, and presses Enter. The Windows option accepts up to 96 characters from a simple HTTPS address. Use **Focused browser** for addresses with spaces, percent escapes, shell punctuation, or other characters outside that set. Match the pad's US or French (Legacy, AZERTY) selection to the Windows keyboard layout. [SayoDevice One-key Web](https://raw.githubusercontent.com/Sayobot/SayoDevice_manual/main/docs/en/docs/std/web_hid/key.md#one-key-web) · [Windows Run](https://support.microsoft.com/en-us/accessibility/windows/use-a-screen-reader-to-navigate-windows-support-tools)

If the computer reports Caps Lock on, one-shot typing compensates for its effects on the selected layout, including digits and punctuation on French (Legacy, AZERTY). The correction leaves the computer's lock state in place. French one-shot typing and saving the layout to the pad require firmware 1.35 or later. [Legacy French shift states](https://kbdlayout.info/KBDFR/shiftstates)

## Keyboard lock modes

In **Advanced keys**, **Num Lock virtual layer** selects a binding when Num Lock is on and another when it is off. The choice is made at the start of each press. Until the computer supplies its keyboard LED report, the pad uses the off binding.

Choose **Keyboard and locks** to set Num Lock, Caps Lock, or Scroll Lock around a shortcut. The **Before** choices are Keep, On, Off, and Toggle. The **After** choices are Keep, On, Off, and Restore. Restore uses the value reported when the action started. Select **No key** and leave the modifier mask at zero for a lock-only action.

The pad waits for confirmation from the computer after each lock change. If a change goes unconfirmed, it skips further shortcut steps and attempts to restore the changes the computer already confirmed. Opening the configurator cancels a pending shortcut and attempts the same restoration. A USB unplug can interrupt restoration. **Device test** shows the host-reported locks and the last result after reconnecting to the configurator. Both modes require firmware 1.5. [SayoDevice key modes](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md) · [USB HID keyboard specification](https://www.usb.org/sites/default/files/hid1_11.pdf#page=69)

## Import a Sayo script or type Unicode

Open **Sequences & text**, select a sequence, and expand **Import Sayo script or backup**. Paste UTF-8 script source, open a SayoDevice per-script JSON export, or open a raw script BIN file. Any compiled file opens as readable source. Select **Translate script**, review the sequence, and select **Apply sequence**. In **Advanced keys**, choose **Sequence / text** for the desired switch, select the slot, and save the profile to the pad. Translation, preview, and profile import do not execute any keystrokes. [SayoDevice script editing guide](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script_edit.md)

The per-script JSON format has a `steps` array with a numeric `mode` and its operand-byte `values` in each step. A raw BIN contains those same instruction bytes in order. The importer resolves branch destinations to source labels and identifies unsupported values by step number or byte address.

To recover a script or saved text from a SayoDevice V1.0 `.sayobak` file, open the file in the same panel and select an **Item in backup**. Scripts open as source, with their original names where available. FriendsPad decodes saved ASCII, GB18030 and UTF-16LE assets and previews the corresponding sequence. UTF-16LE uses Windows Unicode. GB18030 uses Windows GBK for text covered by code page 936 and Windows Unicode for other BMP characters. Text beyond the BMP is visible in the editor. The selected FriendsPad slot is the destination when you apply the preview. [SayoDevice one-key text](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md#one-key-text)

The translator supports immediate keyboard, modifier, mouse, controller, and media events. `MODE_JOG` completes the current run and `MOD_MOMENTARY` stops when the switch is released. The default mode toggles playback on the next press. Each of the four slots holds up to 96 steps. Delays after supported events can share a step, and a 32-bit immediate can use two steps. The importer shows the source line for an unrecognized instruction. [SayoDevice instruction reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

### Script control flow

On firmware 1.50 or later, add **Enter jog mode** in the command editor or write `mode-jog` in the sequence. Once the script reaches that row, pressing its trigger again leaves the current run active. A toggle script can still be stopped by a second press before the row runs or when a branch skips it. Explicit stop and exit commands still apply. Imports preserve Sayo `MODE_JOG` wherever it executes, including within linked scripts. A leading `MODE_JOG` in a standalone import can use the existing `mode once` header. [SayoDevice script instructions](https://raw.githubusercontent.com/Sayobot/SayoDevice_manual/main/docs/en/docs/std/web_hid/script.md)

Use `WAIT_IF_PRESS` to wait for release, or `WAIT_IF_RELEASE` to wait for the next press. `JZ`, `JNZ`, and `DJNZ` support branches and countdown loops. `EXIT_IF_ANYKEY` stops the sequence after a new physical press on either switch. Register commands include `MOV`, `MOV8`, `MOV16`, `MOV32`, `CLR`, `INC`, `DEC`, addition, subtraction, and `DIV_A`. The translator accepts `SLEEP_VAL` and register-driven keyboard presses and releases.

Each running script has 16 private registers. `A` and `B` are aliases for `R6` and `R7`. The input registers include `KEY_IO`, physical press count, time, and the host's keyboard lock bits. `KEY_IO` reads zero when the assigned physical switch is pressed. The runtime yields between instruction batches to keep switch scanning and USB processing running.

For example, `MODE_JOG` followed by `WAIT_IF_PRESS` lets the same running script watch for a second click. Load a countdown, sleep 1 ms in the loop, check `JZ KEY_IO` for the second press, and use `DJNZ` to return to that loop until the countdown ends. Press and release your two chosen shortcuts in the resulting branches.

### Script arithmetic and subroutines

Firmware 1.9 adds bitwise operations, shifts, signed extension, 16-bit and 32-bit arithmetic immediates, and three-register arithmetic. The importer also accepts `CMP`, `CJNE`, `JC`, `JNC`, `CALL`, `RET`, `PUSH` and `POP`. Arithmetic stores the low 32 bits. Comparisons use unsigned values. A shift of 32 or more produces zero. The subroutine stack holds 16 values or return addresses per running sequence. A divide by zero, stack fault, or invalid return ends that sequence and releases its held controls.

This source calls one subroutine twice to send the B key. Applying the import shows the translated instructions and the step count. Bind the slot to either switch before saving to the pad.

```text
MODE_JOG
MOV8 R0 2
.again:
CALL emit
DJNZ R0 again
EXIT
.emit:
MOV8 R1 4
OR8 R1 1
PRESS_GK_VAL R1
SLEEP 35
RELEASE_GK_VAL R1
SLEEP 15
RET
```

Choose **French (Legacy, AZERTY)** under **Keyboard layout** to convert text for the matching Windows layout. Conversion supports printable ASCII, the layout's shifted punctuation, and accents available on that layout. Imported Sayo text uses the backup's layout when specified. Stored text sequences contain HID strokes, so use the same layout with Caps Lock off during playback. [Legacy French layout](https://kbdlayout.info/KBDFR/shiftstates)

For other characters, select **Windows Unicode**. You can also open a short GB18030 or GBK plain-text file under **Import GB18030 text**. The browser decodes the file to Unicode. During playback, the pad sends hexadecimal Unicode input through Alt and the numeric keypad. This requires the US keyboard layout, Windows `EnableHexNumpad`, Num Lock, and support in the active application. The mode accepts characters in the Basic Multilingual Plane. Check your target application with a short sequence first. [Windows hex input guidance](https://learn.microsoft.com/en-us/answers/questions/5831535/alt-codes-are-not-working-at-all-%28windows-11%29)

Choose **Windows GBK Alt codes** on firmware 1.37 or later to send decimal keypad codes for Windows code page 936. For example, `gbk D6D0` sends Alt+054992 for `中`. The Windows input method and the focused application must accept code page 936 Alt codes. Turn on Num Lock and test in the intended field. This mode covers the printable single-byte and double-byte characters in Microsoft's CP936 table. [Microsoft code page reference](https://learn.microsoft.com/en-us/windows/win32/intl/code-page-identifiers) · [Windows Alt-code behavior](https://superuser.com/questions/348674/which-character-encoding-is-used-for-alt-codes/1937596)

Profiles with basic imported scripts or Unicode commands require firmware 1.3 or later. Control flow and slots longer than 24 steps require firmware 1.8. Advanced arithmetic and subroutines require firmware 1.9. The configurator opens older profile files and negotiates the supported protocol with older firmware. Sequences are stored in readable form, so use the vault for passwords.

### Key parameters and shared registers

In **Advanced keys**, select **Script with parameters**, choose a sequence, and enter `V0` through `V3` for the selected switch and layer. Each value is an unsigned byte from 0 to 255. A script starts with those values, and `VALUE_RELOAD V0` restores the initial value of `V0` for that run. Writes to a parameter keep the low eight bits. Ordinary **Sequence / text** bindings start with four zeros.

This example uses `V0` as the keyboard usage and `V1` as the hold time in milliseconds. Set `V0` to 4 on the left switch and 5 on the right, set `V1` to 35 on both, and assign the same slot to each switch to type A or B.

```text
MODE_JOG
PRESS_GK_VAL V0
SLEEP_VAL V1
RELEASE_GK_VAL V0
EXIT
```

Both scripts can read and write `GL_0` through `GL_63`. The registers are volatile and start at zero when the pad starts or switches between play and configuration. Writing a value from 4 to 64 to `GL_SIZE` sets the enabled count for both scripts. Reducing the count clears the disabled registers, and reads from a disabled register return zero. When both sides run during the same firmware update, the left script runs first. Key parameters and shared registers require firmware 1.10. [SayoDevice register reference](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

## Mouse, gamepad, and media

In **Advanced keys**, choose **Relative mouse** to hold up to five buttons and send signed X, Y, vertical scroll, and horizontal scroll steps. Positive movement points right or up. A press moves immediately, then repeats at the configured interval while held. **Mouse presets** keeps the existing simple actions. **Absolute pointer** positions the cursor on the desktop and can left-click.

Choose **Gamepad button** for buttons 1 through 128 or **Gamepad direction** for the eight hat directions. Sayo `PRESS_GAK 0` addresses FriendsPad button 1, so ID 127 addresses button 128. **Key-to-axis** can use calibrated travel to drive X, Y, Z, Rx, Ry, or Rz, or move the mouse or scroll wheel with adjustable speed and repeat timing. It waits for each switch to return to rest after connection and applies that switch's top deadzone. For a controller axis, choose whether the released key rests at the center or at one end. Explicit X/Y mappings take precedence over the global Hall-to-X/Y option for those axes. Two switches mapped to the same controller axis add their travel contributions and clamp at the axis limit.

On firmware 1.53 or later, **Sayo mouse travel** uses the stock O3C response for mouse X, Y and the wheel. The keypad sends larger steps more often as you press deeper. Returning to the configured top deadzone stops movement. The Sayo backup importer maps alignment 0 and 2 to the same direction and 1 and 3 to the opposite direction. The configurator shows the resulting movement, including up and down for mouse Y and the wheel. When both keys update the same axis before the USB report goes out, the latest step takes precedence. [SayoDevice key modes](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md#key-to-axis) · [Sayo firmware manifest](https://a.sayobot.cn/firmware/update/9/config.json)

Media mappings include additional brightness, browser, and playback commands. Availability depends on the host application and display. The dial continues to send relative steps. The new advanced HID mappings, media commands, and controller script events require firmware 1.4. The stored profile format still reads settings created by earlier releases. Generic gamepad support depends on the game. [SayoDevice key modes](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md) · [Microsoft HID controller support](https://learn.microsoft.com/en-us/gaming/gdk/docs/features/common/input/hardware/input-hardware-interfaces?view=gdk-2610)

On firmware 1.49 or later, choose **Advanced keys → Media repeat**, select a command, and set **Presses per activation** from 1 to 255. The burst completes after you release the switch. The ordinary **Media** action holds the command for as long as you hold the switch. Standalone media bindings from a Sayo backup use the native repeat action and leave all four sequence slots available. The importer can still create a sequence when connected to earlier FriendsPad firmware or when restoring repeat actions inside DKS or timed key bindings. [SayoDevice media controls](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/key.md#media-controls)

Firmware 1.52 adds the rest of the 30 documented Sayo media IDs, including camera access, recording, screenshots, broadcasting, bass, treble and File Explorer. These controls are available for keys, the dial, timed and dynamic outputs, and scripts. The table matches the USB reports in stock O3C firmware 2366. Sayo's `OpenGameBar` alias sends the USB usage for saving a recent game clip. Select **Open game capture overlay** to send the USB command for opening the overlay. The host OS or application decides which media controls it handles. [Sayo firmware manifest](https://a.sayobot.cn/firmware/update/9/config.json) · [USB-IF Consumer usage table](https://www.usb.org/sites/default/files/hut1_6.pdf#page=129)

Imported `PRESS_MU_VAL` and `RELEASE_MU_VAL` commands accept Sayo's original numeric IDs in registers. When a script computes one of the newly supported IDs at runtime, run it on firmware 1.52 or later.

### Pointer, controller, and Dial scripts

Enable the corresponding collections in **Lighting & USB**, then save and reconnect the pad. Sayo script source, JSON, and raw BIN imports support these commands. The firmware version required for signed pixel coordinates is listed below. [SayoDevice script instructions](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/script.md)

| Command | Behavior on FriendsPad |
| --- | --- |
| `MO_XYZ`, `MO_XYZ_VAL` | Move a relative mouse axis using a signed byte. Axis 0 is X, 1 is Y, and 2 is the wheel. Positive values move right, down, or scroll up. |
| `TB_XY`, `TB_XY_VAL` | Use signed pixel coordinates with the saved screen area on firmware 1.45 or later. `pointer-pixels` reads a packed X and Y literal. `pointer-pixel-register` reads the low 16 bits of two registers. |
| `GA_XYZ`, `GA_XYZ_VAL` | Set one of six gamepad axes. The 16-bit input range maps to the existing report range of −127 through 127. Axis values from a script clear when it ends. |
| `DIAL_DATA`, `DIAL_DATA_VAL` | Release the Dial button with 0, press it with 1, or send five degrees clockwise with 2 and counterclockwise with 3. |
| Register-driven button presses and releases | Read a modifier mask, mouse button mask, compatible Sayo media control, or gamepad button index from a register. Gamepad button 1 uses index 0. |

Add delays around held buttons and axes so the host has time to receive both states. Relative mouse movement, the most recent scripted absolute position, and Dial rotation wait for the USB endpoint when another report is in flight.

### Absolute screen area

In **Lighting & USB → Screen area**, give the pixel distance from the calibration origin to the left, top, right, and bottom edges. The initial extents are 0, 0, 1920, and 1080. The origin is the midpoint of the absolute USB range. Negative script coordinates use the left and top extents. Positive coordinates use the right and bottom extents. A zero extent keeps that direction at the origin. Input beyond a configured edge is clipped.

For example, translate `TB_XY -640 -360` to use the left and top extents. The equivalent register command is `TB_XY_VAL R0 R1` with signed pixel values in the low 16 bits. A full FriendsPad profile includes the area. An individual sequence backup retains its pixel commands and uses the destination pad’s area during playback. Existing `pointer-literal` and `pointer-register` commands continue to use raw USB units, independent of the area. [SayoDevice screen area](https://raw.githubusercontent.com/Sayobot/SayoDevice_manual/main/docs/en/docs/std/web_hid/device_option.md)

## USB functions

**Lighting & USB** lets you choose whether the computer sees media controls, a relative mouse, a gamepad, or an absolute pointer. Save to pad, then unplug and reconnect USB. The same page shows the optional functions active on the current connection. Enable media controls to use the dial. Keyboard input, browser configuration, and firmware update access stay available with every combination.

The optional 500 ms power-on delay gives the host more time before the keypad connects. It applies on the next power cycle. Earlier profiles enable the media, mouse, gamepad, and absolute pointer collections and use normal startup timing. [SayoDevice device options](https://github.com/Sayobot/SayoDevice_manual/blob/main/docs/en/docs/std/web_hid/device_option.md)

### Windows Dial

In **Lighting & USB → USB functions**, enable **Windows Dial** and save to the pad. Unplug and reconnect USB to apply it. Windows can use relative rotation from the potentiometer as a Radial Controller. In **Advanced keys**, assign **Windows Dial button** to either Hall switch to click or hold the Dial button. Which tool rotation operates depends on the app and the selected Windows Dial tool. [Microsoft Windows Dial interaction guide](https://learn.microsoft.com/en-us/windows/apps/design/input/windows-wheel-interactions)

Windows Dial mode routes the potentiometer to the wheel collection. Separate media shortcuts still work while **Media controls** is enabled. Reversing the dial works in either mode. Each debounced potentiometer step sends five degrees of virtual rotation. The configured media mappings apply again after disabling Windows Dial, saving, and reconnecting USB. [Microsoft radial controller input specification](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/radial-controller-input-reports)

## PCB5 connections

| Carrier component | XIAO pin | Function |
| --- | --- | --- |
| U2, left linear Hall output | D0 / A0 / P014 | Left calibrated analog travel |
| U3, right linear Hall output | D1 / A1 / P000 | Right calibrated analog travel |
| RV1, 10 kΩ linear wiper | D2 / A2 / P001 | Relative dial events |
| SSD1306 SDA and SCL | D4 / P206 and D5 / P100 | 128 × 64, I²C 0x3C or 0x3D |
| RGB pixel | XIAO onboard | Single indicator LED |
| USB-C | Native USB | CDC and HID composite reports |

The ADC driver handles increasing and decreasing Hall outputs. The percentages describe the calibrated signal span. Check for a smooth reading from rest to full press and for at least 200 ADC counts per switch. Calibrate after a switch swap. Sensitivity controls interact with magnet geometry and sensor noise.

Rapid trigger has separate Parameters and Response curve views. The curve shows the mapping from calibrated Hall input to tuned travel and marks the first actuation threshold. The dot follows the selected switch in the simulator or while the pad is connected. Changes to a connected pad's curve take effect there when you save.

The app mutes input while configuring. The pad resumes with its saved settings after disconnect or a 3.5-second serial timeout. The dial sends relative volume steps by default. You can change the clockwise and counterclockwise actions in Device. Both keys should return to rest after connection or test mode before starting play.

## Rebuild

Use the full FriendsPad Firmware Kit for sources and tests.

Install Seeed Renesas Board 1.2.0 from the [Seeed board index](https://files.seeedstudio.com/arduino/package_renesas_1.2.0_index.json). The RGB driver uses [Adafruit NeoPixel 1.12.3](https://github.com/adafruit/Adafruit_NeoPixel/tree/1.12.3). These tools are only needed to build the source. Use the bundled .bin to flash without them.

Run the compiler and browser build from this folder. Copy build/FriendsPad.ino.bin to FriendsPad-RA4M1.bin and write its SHA-256 to the accompanying .sha256 file before running the HTML builder.

```text
arduino-cli lib install "Adafruit NeoPixel@1.12.3"
arduino-cli compile --fqbn Seeeduino:renesas_uno:XIAO_RA4M1 --output-dir build FriendsPad
node web/bundle.cjs

zig cc -x c++ -std=c++17 -target wasm32-wasi -O1 -UNDEBUG -Itests/fake tests/host.cpp -o host.wasm
node tests/run.cjs host.wasm
node tests/dfu.cjs
node tests/vault.cjs
node tests/companion.cjs <geckodriver> <firefox-binary>
node tests/flash-browser.cjs chrome
node tests/browser.cjs host.wasm chrome
node tests/browser.cjs host.wasm msedge
node tests/firefox.cjs <geckodriver> <firefox-binary> host.wasm
```

The test scripts use Node 24, Playwright for Chromium, and geckodriver for Firefox. The DFU host test decodes the official bootloader's descriptors and checks image length, write, manifest and verification flow. The Firefox test uses an isolated browser profile. A simulated serial port connects each browser to the C++ protocol.

## Persistence and protocol

The FP1 base configuration is compatible with 1.0. Firmware 1.11 reads the CRC-checked records from 1.1 through 1.10. `XINFO` negotiates the original 1,436-byte extension. Versions 2 through 5 use the 2,300-byte layout. Version 3 allows the 1.9 arithmetic and stack commands, version 4 allows key parameters and shared registers, and version 5 allows the 1.11 HID script instructions. `XGET offset` reads a slice as hex. `XBEGIN`, ordered `XPUT offset hex` chunks, and `XEND` stage and validate a complete extension before replacing its RAM copy. The firmware requires a compatible protocol version to replace an extension with existing advanced scripts. `SAVE` verifies a combined basic configuration and extension record in data flash. `LIVE LOCKS` appends the host lock bitmask and the last lock-action result. `HIDINFO` returns the enabled USB function bitmask at startup and the startup-delay flag. The 1.0 record blocks remain readable for migration. Data-flash records alternate across disjoint blocks with CRC checks. USB flash goes through code flash only. The 1.2 `VBEGIN`, `VPUT`, and `VEND` commands stage a temporary input. `VCLEAR` clears it. `PLAY` can arm it in RAM if its deadline has not passed.

The NeoPixel library is LGPL-licensed. Its source and license are available at the pinned library link above.
