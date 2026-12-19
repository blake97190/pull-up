import NaturalLanguage
import Foundation
// usage: emb <lang> < input.json  ({"theme":{"anchors":[..],"words":[..]}})  -> json {theme:{word:score}}
let langs:[String:NLLanguage]=["en":.english,"fr":.french,"es":.spanish,"pt":.portuguese]
let L=CommandLine.arguments[1]
guard let e=NLEmbedding.wordEmbedding(for: langs[L]!) else { print("{\"error\":\"no embedding\"}"); exit(1) }
let data=FileHandle.standardInput.readDataToEndOfFile()
let inp=try! JSONSerialization.jsonObject(with:data) as! [String:[String:[String]]]
var out:[String:[String:Double]]=[:]
func vec(_ w:String)->[Double]?{ e.vector(for:w.lowercased()) }
func norm(_ v:[Double])->[Double]{ let n=sqrt(v.reduce(0){$0+$1*$1}); return n>0 ? v.map{$0/n} : v }
for (t,o) in inp {
  let anchors=o["anchors"]!.compactMap{vec($0)}.map(norm)
  var r:[String:Double]=[:]
  for w in o["words"]! {
    guard let v=vec(w) else { r[w] = -9; continue }
    let nv=norm(v)
    // mean of top-5 similarities to anchors (robust to theme spread)
    let sims=anchors.map{ a in zip(a,nv).reduce(0){$0+$1.0*$1.1} }.sorted(by:>)
    let k=min(5,sims.count); r[w]=k>0 ? sims.prefix(k).reduce(0,+)/Double(k) : -9
  }
  out[t]=r
}
let j=try! JSONSerialization.data(withJSONObject:out)
FileHandle.standardOutput.write(j)
