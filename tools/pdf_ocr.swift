// 画像だけのPDFを Mac の文字認識（Vision、無料・端末内）でテキストにする。 pdf_ocr in.pdf out.txt
import Foundation
import PDFKit
import Vision
import AppKit
let a = CommandLine.arguments
guard let doc = PDFDocument(url: URL(fileURLWithPath: a[1])) else { exit(1) }
var out = ""
for i in 0..<doc.pageCount {
  guard let page = doc.page(at: i) else { continue }
  let r = page.bounds(for: .mediaBox); let sc: CGFloat = 3
  let img = NSImage(size: NSSize(width: r.width * sc, height: r.height * sc))
  img.lockFocus()
  NSColor.white.set(); NSRect(x: 0, y: 0, width: r.width * sc, height: r.height * sc).fill()
  let ctx = NSGraphicsContext.current!.cgContext; ctx.scaleBy(x: sc, y: sc); page.draw(with: .mediaBox, to: ctx)
  img.unlockFocus()
  guard let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
  let req = VNRecognizeTextRequest(); req.recognitionLanguages = ["ja-JP", "en-US"]; req.recognitionLevel = .accurate; req.usesLanguageCorrection = true
  try? VNImageRequestHandler(cgImage: cg).perform([req])
  let all = (req.results ?? []).filter { $0.topCandidates(1).first != nil }.sorted { $0.boundingBox.minY > $1.boundingBox.minY }
  // 段組み: 横方向で文字がほとんど無い隙間を段の境目にする。境目をまたぐ行（見出し等）で帯に区切り、帯ごとに左の段から読む
  var cov = [Int](repeating: 0, count: 100)
  for o in all { for k in max(0, Int(o.boundingBox.minX * 100))..<min(100, Int(o.boundingBox.maxX * 100) + 1) { cov[k] += 1 } }
  let mx = cov.max() ?? 0
  var cuts: [Double] = []; var k = 8
  while k < 92 {
    if cov[k] <= mx / 12 && cov[k - 8..<k].contains(where: { $0 > mx / 3 }) {
      var e = k; while e < 92 && cov[e] <= mx / 12 { e += 1 }
      if cov[e..<min(100, e + 8)].contains(where: { $0 > mx / 3 }) { cuts.append(Double(k + e) / 200) }
      k = e
    }
    k += 1
  }
  var obs: [VNRecognizedTextObservation] = []
  if cuts.isEmpty {
    obs = all.sorted { abs($0.boundingBox.minY - $1.boundingBox.minY) > 0.008 ? $0.boundingBox.minY > $1.boundingBox.minY : $0.boundingBox.minX < $1.boundingBox.minX }
  } else {
    let col = { (o: VNRecognizedTextObservation) in cuts.filter { Double(o.boundingBox.midX) > $0 }.count }
    let spans = { (o: VNRecognizedTextObservation) in cuts.contains { Double(o.boundingBox.minX) < $0 - 0.02 && Double(o.boundingBox.maxX) > $0 + 0.02 } }
    var band: [VNRecognizedTextObservation] = []
    func flush() { for c in 0...cuts.count { obs += band.filter { col($0) == c } }; band = [] }
    for o in all { if spans(o) { flush(); obs.append(o) } else { band.append(o) } }
    flush()
  }
  out += "=====PAGE \(i + 1)=====\n" + obs.compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n") + "\n"
}
try! out.write(toFile: a[2], atomically: true, encoding: .utf8)
