import AVFoundation
import CoreGraphics
import CoreMedia
import CoreVideo
import Foundation
import ImageIO

guard CommandLine.arguments.count >= 4 else {
  fputs("Usage: swift encode-mp4.swift <frames-dir> <output.mp4> <fps>\n", stderr)
  exit(1)
}

let framesDir = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])
let fps = Int32(CommandLine.arguments[3]) ?? 24

let fm = FileManager.default
if fm.fileExists(atPath: outputURL.path) {
  try fm.removeItem(at: outputURL)
}

let frameURLs = try fm.contentsOfDirectory(at: framesDir, includingPropertiesForKeys: nil)
  .filter { $0.pathExtension.lowercased() == "png" }
  .sorted { $0.lastPathComponent < $1.lastPathComponent }

guard let firstURL = frameURLs.first,
      let firstSource = CGImageSourceCreateWithURL(firstURL as CFURL, nil),
      let firstImage = CGImageSourceCreateImageAtIndex(firstSource, 0, nil) else {
  fputs("No PNG frames found in \(framesDir.path)\n", stderr)
  exit(1)
}

let width = firstImage.width
let height = firstImage.height

let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true

let videoSettings: [String: Any] = [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: width,
  AVVideoHeightKey: height,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: 650_000,
    AVVideoMaxKeyFrameIntervalKey: Int(fps * 2),
    AVVideoProfileLevelKey: AVVideoProfileLevelH264MainAutoLevel,
  ],
]

let input = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
input.expectsMediaDataInRealTime = false

let adaptorAttributes: [String: Any] = [
  kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA),
  kCVPixelBufferWidthKey as String: width,
  kCVPixelBufferHeightKey as String: height,
  kCVPixelBufferCGImageCompatibilityKey as String: true,
  kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
]

let adaptor = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: input,
  sourcePixelBufferAttributes: adaptorAttributes
)

guard writer.canAdd(input) else {
  fputs("Could not add video input to AVAssetWriter.\n", stderr)
  exit(1)
}
writer.add(input)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

let colorSpace = CGColorSpaceCreateDeviceRGB()
let bitmapInfo = CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue

for (index, url) in frameURLs.enumerated() {
  while !input.isReadyForMoreMediaData {
    Thread.sleep(forTimeInterval: 0.005)
  }
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
        let pool = adaptor.pixelBufferPool else {
    fputs("Failed to load frame \(url.lastPathComponent)\n", stderr)
    exit(1)
  }
  var pixelBufferOut: CVPixelBuffer?
  let status = CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pixelBufferOut)
  guard status == kCVReturnSuccess, let pixelBuffer = pixelBufferOut else {
    fputs("Failed to allocate pixel buffer\n", stderr)
    exit(1)
  }
  CVPixelBufferLockBaseAddress(pixelBuffer, [])
  defer { CVPixelBufferUnlockBaseAddress(pixelBuffer, []) }
  guard let baseAddress = CVPixelBufferGetBaseAddress(pixelBuffer),
        let ctx = CGContext(
          data: baseAddress,
          width: width,
          height: height,
          bitsPerComponent: 8,
          bytesPerRow: CVPixelBufferGetBytesPerRow(pixelBuffer),
          space: colorSpace,
          bitmapInfo: bitmapInfo
        ) else {
    fputs("Failed to create CGContext\n", stderr)
    exit(1)
  }
  ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
  let presentationTime = CMTime(value: CMTimeValue(index), timescale: fps)
  if !adaptor.append(pixelBuffer, withPresentationTime: presentationTime) {
    fputs("Failed to append frame \(index): \(writer.error?.localizedDescription ?? "unknown")\n", stderr)
    exit(1)
  }
}

input.markAsFinished()
let semaphore = DispatchSemaphore(value: 0)
writer.finishWriting { semaphore.signal() }
semaphore.wait()

if writer.status != .completed {
  fputs("MP4 encoding failed: \(writer.error?.localizedDescription ?? "unknown")\n", stderr)
  exit(1)
}
print("Encoded \(frameURLs.count) frames to \(outputURL.path)")
