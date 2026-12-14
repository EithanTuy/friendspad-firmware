'use strict';
const messages = {
  UPDATE:'Update the pad to FriendsPad 1.1 or later to save advanced settings.',
  SCRIPT_UPDATE:'Flash FriendsPad 1.3 or later to save a Sayo source script or Windows Unicode sequence.',
  HID_UPDATE:'Flash FriendsPad 1.4 or later to save these mouse, gamepad, or media settings.',
  LOCK_UPDATE:'Flash FriendsPad 1.5 or later to save keyboard lock modes.',
  USB_FEATURE_UPDATE:'Flash FriendsPad 1.6 or later to change which USB functions the pad exposes.',
  DIAL_UPDATE:'Flash FriendsPad 1.7 or later to enable Windows Dial mode.',
  FLOW_UPDATE:'Flash FriendsPad 1.8 or later for longer sequences and script control flow.',
  SCRIPT_MATH_UPDATE:'Use the FriendsPad 1.9 configurator and firmware for these arithmetic or subroutine commands.',
  SCRIPT_REGISTER_UPDATE:'Use the FriendsPad 1.10 configurator and firmware for script parameters and shared registers.',
  SCRIPT_HID_UPDATE:'Use the FriendsPad 1.11 configurator and firmware for these script HID commands.',
  RT_MATCH_UPDATE:'Flash FriendsPad 1.12 or later to save the RT Match timer.',
  DKS_UPDATE:'Flash FriendsPad 1.13 or later to save dynamic keystrokes.',
  DKS_OUTPUT_UPDATE:'Flash FriendsPad 1.14 or later to save mouse, media, gamepad or sequence rows in dynamic keystrokes.',
  DEVICE_CONTROL_UPDATE:'Use FriendsPad 1.15 or later for on-pad device controls.',
  LAYER_SOCD_UPDATE:'Use FriendsPad 1.16 or later to save per-layer SOCD pairs.',
  TIMED_ACTIONS_UPDATE:'Use FriendsPad 1.17 or later to save Multi-Tap or Toggle Key actions.',
  OLED_ANIMATION_UPDATE:'Flash FriendsPad 1.19 or later to save an OLED animation.',
  KEY_PATTERN_UPDATE:'Flash FriendsPad 1.20 or later to save this key or layer action.',
  TIMED_SHORTCUT_UPDATE:'Flash FriendsPad 1.34 or later to use timed shortcuts.',
  MEDIA_REPEAT_UPDATE:'Flash FriendsPad 1.49 or later and use its configurator to edit native media repeats.',
  MEDIA_COMMAND_UPDATE:'Flash FriendsPad 1.52 or later and use its configurator to edit the expanded media controls.',
  SAYO_MOUSE_TRAVEL_UPDATE:'Flash FriendsPad 1.53 or later to use Sayo mouse travel.',
  SCRIPT_JOG_UPDATE:'Flash FriendsPad 1.50 or later and use its configurator to edit runtime jog commands.',
  TEXT_LAYOUT_UPDATE:'Flash FriendsPad 1.35 or later to save the French keyboard layout.',
  SCRIPT_THREAD_UPDATE:'Flash FriendsPad 1.36 or later to run parallel scripts.',
  WINDOWS_GBK_UPDATE:'Flash FriendsPad 1.37 or later to run Windows GBK Alt codes.',
  FINE_HALL_UPDATE:'Flash FriendsPad 1.38 or later to save millimeter tuning.',
  METRIC_HALL_UPDATE:'Flash FriendsPad 1.43 or later to save full-travel millimeter tuning.',
  RELEASE_DELAY_UPDATE:'Flash FriendsPad 1.44 or open a current configurator to change post-release debounce.',
  SCREEN_AREA_UPDATE:'Flash FriendsPad 1.45 or later to use screen area settings or pixel pointer commands.',
  COUNTER_WRITE:'The tap counters could not be cleared in flash. Try again.',
  SCRIPT_KEY_CONTROL_UPDATE:'Flash FriendsPad 1.39 or later to start or stop sequences by key.',
  GLOBAL_RT_UPDATE:'Flash FriendsPad 1.40 or later to use Global rapid trigger.',
  HALL_SAMPLING_UPDATE:'Flash FriendsPad 1.41 or later to use Hall multi-sampling.',
  RANGED_RT_UPDATE:'Flash FriendsPad 1.42 or later to use Sayo range or wider range bounds.',
  SCRIPT_MEMORY_UPDATE:'Flash FriendsPad 1.21 or later to save scripts that use allocated memory.',
  SCRIPT_TIMING_UPDATE:'Flash FriendsPad 1.22 or later to save scripts that use signed comparison jumps or random delays.',
  SCRIPT_ADDRESS_UPDATE:'Flash FriendsPad 1.23 or later to save scripts that use register jump addresses or read the program counter.',
  SCRIPT_TRANSFER_UPDATE:'Flash FriendsPad 1.24 or later to save scripts that jump from one sequence to another.',
  SCRIPT_REPORT_UPDATE:'Flash FriendsPad 1.25 or later to save scripts that send or wait for HID updates.',
  SCRIPT_ROM_UPDATE:'Flash FriendsPad 1.26 or later to save scripts that read their original bytecode.',
  SCRIPT_KEYBOARD_UPDATE:'Flash FriendsPad 1.27 or later to save scripts that access layers or set keyboard locks.',
  HALL_TRAVEL_UPDATE:'Flash FriendsPad 1.28 or later to save physical switch travel or scripts that read it.',
  SCRIPT_PRINT_UPDATE:'Flash FriendsPad 1.29 or later to save scripts that type register values.',
  SCRIPT_LIGHT_UPDATE:'Flash FriendsPad 1.30 or later to save scripts that control lighting.',
  SCRIPT_TEST_BUSY:'Stop the sequence test before changing settings.',
  SCRIPT_TEST_EMPTY:'Enter a sequence with at least one executable step.',
  SEQUENCE_NAMES_UPDATE:'Flash FriendsPad 1.33 to save sequence names to this pad. You can also keep them in a profile export.',
  RAIL:'A Hall reading hit the ADC limit. Check sensor wiring, orientation and magnet clearance.',
  UNSTABLE:'The reading moved too much. Hold both switches still and try again.',
  SHORT_L:'The left switch moved less than 200 ADC counts. Fully press both keys and retry, or check U2.',
  SHORT_R:'The right switch moved less than 200 ADC counts. Fully press both keys and retry, or check U3.',
  REST_FIRST:'Capture the released position first.',
  FLASH:'Flash verification failed. Your previous save is still available. Reconnect and try again.',
  CALIBRATE:'Finish both calibration steps before saving.',
  RANGE:'The pad rejected these settings. Revert or import a valid profile.',
  EXPIRED:'The setup session ended. The pad has returned to play mode. Reconnect to edit it.'
};
class DeviceError extends Error {
  constructor(code) { super(messages[code] || 'The pad rejected the command. Check the firmware version.'); this.code=code; }
}
class PadLink {
  constructor(port) {
    this.port=port; this.chain=Promise.resolve(); this.buffer=''; this.busy=0;
    this.decoder=new TextDecoder(); this.encoder=new TextEncoder();
  }
  async open() {
    await this.port.open({baudRate:115200,bufferSize:1024});
    await this.port.setSignals({dataTerminalReady:true});
    this.reader=this.port.readable.getReader();
    this.writer=this.port.writable.getWriter();
    const version=await this.ask('OPEN','READY');
    if(version.length!==2 || !/^1\.\d+\.\d+$/.test(version[0]) || version[1]!=='PCB5')
      throw Error('This pad needs FriendsPad PCB5 firmware v1.');
    this.version=version[0];
    return this.ask('GET','CFG');
  }
  ask(cmd,expected='OK') {
    this.busy++;
    const run=this.chain.then(()=>this.exchange(cmd,expected));
    this.chain=run.catch(()=>{}).finally(()=>this.busy--);
    return run;
  }
  async exchange(cmd,expected) {
    if(this.closed || this.broken) throw Error('The pad disconnected. Reconnect to edit it.');
    let timer;
    try {
      const timeout=new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('No response. Close other serial apps and check that FriendsPad firmware is installed.')),2200);
      });
      await Promise.race([this.writer.write(this.encoder.encode('FP1 '+cmd+'\n')),timeout]);
      while(true) {
        let end=this.buffer.indexOf('\n');
        if(end<0) {
          if(this.buffer.length>512) throw Error('Invalid data on the XIAO port.');
          const {value,done}=await Promise.race([this.reader.read(),timeout]);
          if(done) throw Error('USB connection closed. Reconnect the pad.');
          this.buffer+=this.decoder.decode(value,{stream:true});
          continue;
        }
        const parts=this.buffer.slice(0,end).trim().split(' ');
        this.buffer=this.buffer.slice(end+1);
        if(parts[0]!=='FP1') continue;
        if(parts[1]==='ERR') throw new DeviceError(parts[2]);
        if(parts[1]!==expected) throw Error('Unexpected reply from the pad. Reconnect to sync.');
        return parts.slice(2);
      }
    } catch(e) {
      if(!(e instanceof DeviceError) || e.code==='EXPIRED') this.broken=true;
      throw e;
    } finally { clearTimeout(timer); }
  }
  async close() {
    if(this.closed) return;
    this.closed=true;
    try { await this.reader?.cancel(); } catch {}
    try { this.reader?.releaseLock(); } catch {}
    try { this.writer?.releaseLock(); } catch {}
    try { await this.port.close(); } catch {}
  }
}
