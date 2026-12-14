#pragma once
#define HID_REPORT_ID(id) 0x85,id,
#define TUD_HID_REPORT_DESC_KEYBOARD(...) 5,1,9,6,0xa1,1,__VA_ARGS__ 0xc0
#define TUD_HID_REPORT_DESC_CONSUMER(...) 5,0x0c,9,1,0xa1,1,__VA_ARGS__ 0xc0
#define TUD_HID_REPORT_DESC_MOUSE(...) 5,1,9,2,0xa1,1,__VA_ARGS__ 0xc0
uint8_t testDescriptor[]={9,2,50,0,2,1,0,0x80,50, 9,4,0,0,1,2,0,0,0, 7,5,0x81,3,8,0,10,
                         9,4,3,0,1,3,0,0,0, 9,0x21,0x11,1,0,1,0x22,0,0, 7,5,0x83,3,64,0,10};
uint8_t testBootUsbOptions=0;
unsigned testUsbDelayCalls=0;
uint8_t readBootUsbOptions() {return testBootUsbOptions;}
void waitBeforeUsb() {++testUsbDelayCalls;}
uint8_t* __USBGetHIDReport(size_t *length);
void __SetupUSBDescriptor() {
  size_t length=0;
  __USBGetHIDReport(&length);
  testDescriptor[41]=uint8_t(length);
  testDescriptor[42]=uint8_t(length>>8);
}
const uint8_t *tud_descriptor_configuration_cb(int) { return testDescriptor; }
bool hidOnline=true,hidFree=true,hidAccept=true;
bool tud_ready() { return hidOnline; }
bool tud_mounted() { return hidOnline; }
enum hid_report_type_t { HID_REPORT_TYPE_INVALID,HID_REPORT_TYPE_INPUT,HID_REPORT_TYPE_OUTPUT,HID_REPORT_TYPE_FEATURE };
bool tud_hid_ready() { return hidFree; }
int lastID=0;
uint8_t lastHid[64]={};
int lastHidLength=0;
unsigned hidReportCount[7]={};
bool tud_hid_report(int id,const void *data,int len) {
  if(!hidAccept||len<0||len>int(sizeof(lastHid))||id<1||id>6)return false;
  ++hidReportCount[id];
  lastID=id;lastHidLength=len;memcpy(lastHid,data,len);return true;
}
bool tud_cdc_connected() { return true; }
int tud_cdc_available() { return 0; }
int tud_cdc_read_char() { return -1; }
int tud_cdc_write_available() { return 256; }
int tud_cdc_write(const char *s,int len) { return len; }
void tud_cdc_write_flush() {}
