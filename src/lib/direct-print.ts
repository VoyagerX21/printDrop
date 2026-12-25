"use client";

export type PrintMethod =
  | "DIRECT_BLUETOOTH"
  | "DIRECT_USB"
  | "DIRECT_SERIAL"
  | "LOCAL_AGENT"
  | "BROWSER_PRINT";

export interface DirectPrintCapabilities {
  webBluetooth: boolean;
  webUsb: boolean;
  webSerial: boolean;
}

export interface LocalAgentPrinter {
  id: string;
  name: string;
  isDefault?: boolean;
  connection?: string;
}

const LOCAL_AGENT_URL = "http://127.0.0.1:17420";

// Common BLE GATT service UUIDs used by 58mm/80mm thermal & portable printers
const COMMON_PRINTER_BLE_SERVICES: BluetoothServiceUUID[] = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];

type NavigatorWithHardware = Navigator & {
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ services?: BluetoothServiceUUID[]; namePrefix?: string }>;
      optionalServices?: BluetoothServiceUUID[];
    }): Promise<BluetoothDeviceLike>;
  };
  usb?: {
    requestDevice(options: {
      filters: Array<{ classCode?: number; vendorId?: number }>;
    }): Promise<USBDeviceLike>;
  };
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
};

type BluetoothServiceUUID = string | number;

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryServices(): Promise<
        Array<{
          getCharacteristics(): Promise<
            Array<{
              properties: { write?: boolean; writeWithoutResponse?: boolean };
              writeValue?(value: BufferSource): Promise<void>;
              writeValueWithResponse?(value: BufferSource): Promise<void>;
              writeValueWithoutResponse?(value: BufferSource): Promise<void>;
            }>
          >;
        }>
      >;
    }>;
    disconnect(): void;
  };
}

interface USBDeviceLike {
  productName?: string;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }>;
  configuration: {
    configurationValue: number;
    interfaces: Array<{
      interfaceNumber: number;
      alternate: {
        endpoints: Array<{
          endpointNumber: number;
          direction: "in" | "out";
          type: "bulk" | "interrupt" | "isochronous";
        }>;
      };
    }>;
  } | null;
}

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
}

export function getDirectPrintCapabilities(): DirectPrintCapabilities {
  if (typeof navigator === "undefined") {
    return { webBluetooth: false, webUsb: false, webSerial: false };
  }
  const nav = navigator as NavigatorWithHardware;
  return {
    webBluetooth: Boolean(nav.bluetooth),
    webUsb: Boolean(nav.usb),
    webSerial: Boolean(nav.serial),
  };
}

/**
 * Optionally probes a partner shop's local PrintDrop Desktop Agent on localhost.
 * Returns null quietly if no local helper is running.
 */
export async function probeLocalAgentPrinters(): Promise<LocalAgentPrinter[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 700);
  try {
    const res = await fetch(`${LOCAL_AGENT_URL}/printers`, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { printers?: LocalAgentPrinter[] };
    if (!Array.isArray(data.printers) || data.printers.length === 0) return null;
    return data.printers;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function printViaLocalAgent(
  printerId: string,
  canvases: HTMLCanvasElement[],
  onProgress?: (msg: string) => void
): Promise<string> {
  const pages: string[] = [];
  try {
    for (let i = 0; i < canvases.length; i++) {
      onProgress?.(`Preparing page ${i + 1} of ${canvases.length}…`);
      pages.push(canvases[i].toDataURL("image/png"));
    }
    onProgress?.("Sending directly to physical printer…");
    const res = await fetch(`${LOCAL_AGENT_URL}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ printerId, pages }),
      cache: "no-store",
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || "Local print agent rejected the job.");
    }
    return printerId;
  } finally {
    pages.fill("");
  }
}

/**
 * Converts a canvas page into crisp 1-bit ESC/POS raster bytes (GS v 0)
 * using Floyd-Steinberg dithering so text and watermarks stay legible on thermal printers.
 */
export function canvasToEscPosRaster(
  source: HTMLCanvasElement,
  targetWidthDots: 384 | 576 = 576
): Uint8Array {
  const scale = targetWidthDots / Math.max(1, source.width);
  const w = targetWidthDots;
  const h = Math.max(1, Math.round(source.height * scale));

  const temp = document.createElement("canvas");
  temp.width = w;
  temp.height = h;
  const ctx = temp.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Unable to prepare raster print buffer.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const rgba = imageData.data;
  const gray = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
  }

  // Floyd-Steinberg error diffusion for sharp text + clean watermarks
  const bytesPerRow = Math.ceil(w / 8);
  const bandHeight = 256;
  const chunks: Uint8Array[] = [];
  // ESC @ (initialize printer)
  chunks.push(new Uint8Array([0x1b, 0x40]));

  for (let yStart = 0; yStart < h; yStart += bandHeight) {
    const sliceH = Math.min(bandHeight, h - yStart);
    const header = new Uint8Array([
      0x1d,
      0x76,
      0x30,
      0x00,
      bytesPerRow & 0xff,
      (bytesPerRow >> 8) & 0xff,
      sliceH & 0xff,
      (sliceH >> 8) & 0xff,
    ]);
    const band = new Uint8Array(bytesPerRow * sliceH);

    for (let dy = 0; dy < sliceH; dy++) {
      const y = yStart + dy;
      for (let x = 0; x < w; x++) {
        const pos = y * w + x;
        const oldVal = gray[pos];
        const newVal = oldVal < 155 ? 0 : 255;
        const err = oldVal - newVal;
        gray[pos] = newVal;

        if (x + 1 < w) gray[pos + 1] += (err * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) gray[pos + w - 1] += (err * 3) / 16;
          gray[pos + w] += (err * 5) / 16;
          if (x + 1 < w) gray[pos + w + 1] += (err * 1) / 16;
        }

        if (newVal === 0) {
          band[dy * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
        }
      }
    }

    chunks.push(header, band);
  }

  // Feed 4 lines + partial cut (GS V 66 0)
  chunks.push(new Uint8Array([0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]));

  // Cleanup temp canvas immediately
  ctx.clearRect(0, 0, w, h);
  temp.width = 0;
  temp.height = 0;
  gray.fill(0);

  const totalLen = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
    c.fill(0);
  }
  return combined;
}

function normalizeHardwareError(err: unknown, mode: "Bluetooth" | "USB" | "Serial"): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes("cancelled") || lower.includes("canceled") || lower.includes("no device selected")) {
    return `No ${mode} printer selected. Try again or use Standard Browser Print below.`;
  }
  if (mode === "USB" && (lower.includes("access denied") || lower.includes("claim") || lower.includes("security"))) {
    return "Your OS driver locked this USB printer (common on Windows for HP/Canon/Epson A4 printers). Use Standard Browser Print below.";
  }
  if (lower.includes("not supported") || lower.includes("undefined")) {
    return `${mode} printing requires Chrome or Edge over HTTPS/localhost. Use Standard Browser Print below.`;
  }
  return msg || `Could not connect to a ${mode} printer.`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function connectAndPrintBluetooth(
  canvases: HTMLCanvasElement[],
  paperWidthDots: 384 | 576,
  onProgress?: (msg: string) => void
): Promise<string> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.bluetooth) {
    throw new Error("Web Bluetooth is unavailable in this browser. Open in Chrome/Edge or use Standard Browser Print.");
  }

  let device: BluetoothDeviceLike | null = null;
  try {
    onProgress?.("Waiting for Bluetooth printer selection…");
    device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: COMMON_PRINTER_BLE_SERVICES,
    });

    if (!device.gatt) {
      throw new Error("Selected Bluetooth device does not support BLE printing (GATT).");
    }

    onProgress?.(`Connecting to ${device.name || "Bluetooth printer"}…`);
    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    let writableChar: {
      properties: { write?: boolean; writeWithoutResponse?: boolean };
      writeValue?(value: BufferSource): Promise<void>;
      writeValueWithResponse?(value: BufferSource): Promise<void>;
      writeValueWithoutResponse?(value: BufferSource): Promise<void>;
    } | null = null;

    for (const service of services) {
      const chars = await service.getCharacteristics();
      const found = chars.find(
        (c) => c.properties.writeWithoutResponse || c.properties.write
      );
      if (found) {
        writableChar = found;
        break;
      }
    }

    if (!writableChar) {
      throw new Error(
        "Connected device has no writable BLE print characteristic (Classic Bluetooth A4 printers aren't supported directly by Chrome)."
      );
    }

    const chunkSize = 180;
    for (let i = 0; i < canvases.length; i++) {
      onProgress?.(`Sending page ${i + 1} of ${canvases.length} over Bluetooth…`);
      const raster = canvasToEscPosRaster(canvases[i], paperWidthDots);
      try {
        for (let offset = 0; offset < raster.byteLength; offset += chunkSize) {
          const slice = raster.subarray(offset, Math.min(offset + chunkSize, raster.byteLength));
          if (writableChar.writeValueWithoutResponse && writableChar.properties.writeWithoutResponse) {
            await writableChar.writeValueWithoutResponse(slice as BufferSource);
          } else if (writableChar.writeValueWithResponse) {
            await writableChar.writeValueWithResponse(slice as BufferSource);
          } else if (writableChar.writeValue) {
            await writableChar.writeValue(slice as BufferSource);
          }
          await sleep(14);
        }
      } finally {
        raster.fill(0);
      }
    }

    return device.name || "Bluetooth Printer";
  } catch (err) {
    throw new Error(normalizeHardwareError(err, "Bluetooth"));
  } finally {
    try {
      if (device?.gatt?.connected) device.gatt.disconnect();
    } catch {
      // ignore disconnect error
    }
  }
}

export async function connectAndPrintUsb(
  canvases: HTMLCanvasElement[],
  paperWidthDots: 384 | 576,
  onProgress?: (msg: string) => void
): Promise<string> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.usb) {
    throw new Error("WebUSB is unavailable in this browser. Open in Chrome/Edge or use Standard Browser Print.");
  }

  let device: USBDeviceLike | null = null;
  let claimedInterface: number | null = null;
  try {
    onProgress?.("Waiting for USB printer selection…");
    device = await nav.usb.requestDevice({
      filters: [{ classCode: 7 }, { classCode: 255 }],
    });

    onProgress?.(`Opening ${device.productName || "USB printer"}…`);
    await device.open();
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const cfg = device.configuration;
    if (!cfg) throw new Error("USB device has no active configuration.");

    let outEndpointNumber: number | null = null;
    for (const iface of cfg.interfaces) {
      const outEp = iface.alternate.endpoints.find(
        (e) => e.direction === "out" && (e.type === "bulk" || e.type === "interrupt")
      );
      if (outEp) {
        claimedInterface = iface.interfaceNumber;
        outEndpointNumber = outEp.endpointNumber;
        break;
      }
    }

    if (claimedInterface === null || outEndpointNumber === null) {
      throw new Error("No writable print endpoint found on this USB device.");
    }

    await device.claimInterface(claimedInterface);

    const chunkSize = 4096;
    for (let i = 0; i < canvases.length; i++) {
      onProgress?.(`Sending page ${i + 1} of ${canvases.length} over USB…`);
      const raster = canvasToEscPosRaster(canvases[i], paperWidthDots);
      try {
        for (let offset = 0; offset < raster.byteLength; offset += chunkSize) {
          const slice = raster.subarray(offset, Math.min(offset + chunkSize, raster.byteLength));
          await device.transferOut(outEndpointNumber, slice as BufferSource);
        }
      } finally {
        raster.fill(0);
      }
    }

    return device.productName || "USB Printer";
  } catch (err) {
    throw new Error(normalizeHardwareError(err, "USB"));
  } finally {
    try {
      if (device && claimedInterface !== null) {
        await device.releaseInterface(claimedInterface);
      }
      if (device) await device.close();
    } catch {
      // ignore close errors
    }
  }
}

export async function connectAndPrintSerial(
  canvases: HTMLCanvasElement[],
  paperWidthDots: 384 | 576,
  onProgress?: (msg: string) => void
): Promise<string> {
  const nav = navigator as NavigatorWithHardware;
  if (!nav.serial) {
    throw new Error("WebSerial is unavailable in this browser. Open in Chrome/Edge or use Standard Browser Print.");
  }

  let port: SerialPortLike | null = null;
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  try {
    onProgress?.("Waiting for Serial / Bluetooth COM printer…");
    port = await nav.serial.requestPort();
    await port.open({ baudRate: 9600 });
    if (!port.writable) throw new Error("Selected serial port is not writable.");
    writer = port.writable.getWriter();

    const chunkSize = 1024;
    for (let i = 0; i < canvases.length; i++) {
      onProgress?.(`Sending page ${i + 1} of ${canvases.length} over Serial…`);
      const raster = canvasToEscPosRaster(canvases[i], paperWidthDots);
      try {
        for (let offset = 0; offset < raster.byteLength; offset += chunkSize) {
          const slice = raster.subarray(offset, Math.min(offset + chunkSize, raster.byteLength));
          await writer.write(slice);
        }
      } finally {
        raster.fill(0);
      }
    }

    return "Serial / Bluetooth COM Printer";
  } catch (err) {
    throw new Error(normalizeHardwareError(err, "Serial"));
  } finally {
    try {
      if (writer) writer.releaseLock();
      if (port) await port.close();
    } catch {
      // ignore
    }
  }
}
