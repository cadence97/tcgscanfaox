// Run: npx tsx tools/test-cardhash.ts   (needs server/node_modules: cd server && npm i)
// The phone (Java) and the database builder (TypeScript) must fingerprint cards identically.
// Writes raw pixels + the TS hashes + a small index, runs the Java CardHash/CardIndex on them,
// and compares.
import sharp from '../server/node_modules/sharp/lib/index.js';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { cardHash, hamming, RECORD, writeRecord, RETRY_BOXES } from '../src/vision/cardHash';

const OUT = '/tmp/parity';
const JAVA = 'modules/scan-vision/android/src/main/java/expo/modules/tcgscanvision';
const imgs = [
  ...['/mnt/user-data/uploads/7588bd91-image.png', '/mnt/user-data/uploads/cae52803-image.png'].filter(existsSync),
  ...(existsSync('/home/claude/opimg') ? readdirSync('/home/claude/opimg').slice(0, 40).map((f) => `/home/claude/opimg/${f}`) : []),
];
(async () => {
  mkdirSync(OUT, { recursive: true });
  const hashes: any[] = [];
  const idx = Buffer.alloc(12 + imgs.length * RECORD);
  idx.write('DSIX', 0);
  idx.writeInt32LE(1, 4);
  idx.writeInt32LE(imgs.length, 8);
  for (let i = 0; i < imgs.length; i++) {
    const { data, info } = await sharp(imgs[i]).removeAlpha().resize(126, 176, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    writeFileSync(`${OUT}/${i}.raw`, data);
    const h = cardHash(data, info.width, info.height, 3);
    const r = cardHash(data, info.width, info.height, 3, RETRY_BOXES[i % RETRY_BOXES.length]);
    hashes.push({ w: info.width, h: info.height, bits: Array.from(h.bits), color: Array.from(h.color), rbits: Array.from(r.bits), rcolor: Array.from(r.color) });
    writeRecord(h, idx, 12 + i * RECORD);
  }
  writeFileSync(`${OUT}/ts.json`, JSON.stringify(hashes));
  writeFileSync(`${OUT}/index.bin`, idx);
  writeFileSync(
    `${OUT}/P.java`,
    `import java.nio.file.*; public class P { public static void main(String[] a) throws Exception {
      int n=${imgs.length}; StringBuilder sb=new StringBuilder("[");
      CardIndex ix=CardIndex.load(new java.io.File("${OUT}/index.bin"));
      for(int i=0;i<n;i++){ byte[] b=Files.readAllBytes(Paths.get("${OUT}/"+i+".raw")); int w=126,h=176; int[] px=new int[w*h];
        for(int k=0;k<w*h;k++) px[k]=0xff000000|((b[k*3]&255)<<16)|((b[k*3+1]&255)<<8)|(b[k*3+2]&255);
        double[] q=CardHash.fromPixels(px,w,h); double[] best=ix.best(q,3); double[] rq=CardHash.fromPixels(px,w,h,CardHash.RETRY_BOXES[i%CardHash.RETRY_BOXES.length]);
        sb.append(i>0?",":"").append("{\\"r\\":").append(java.util.Arrays.toString(rq)).append(",\\"q\\":").append(java.util.Arrays.toString(q)).append(",\\"best\\":").append((int)best[0]).append(",\\"d\\":").append(best[1]).append("}"); }
      System.out.println(sb.append("]")); } }`
  );
  execSync(`cp ${JAVA}/CardHash.java ${JAVA}/CardIndex.java ${OUT}/ && cd ${OUT} && sed -i '1d' CardHash.java CardIndex.java && javac CardHash.java CardIndex.java P.java 2>&1`);
  const java = JSON.parse(execSync(`cd ${OUT} && java -cp . P 2>/dev/null`).toString());
  let worstBits = 0, worstColor = 0, selfOk = 0;
  for (let i = 0; i < imgs.length; i++) {
    const t = hashes[i], j = java[i];
    const jb = new Uint32Array(j.q.slice(0, 8));
    worstBits = Math.max(worstBits, hamming(new Uint32Array(t.bits), jb));
    for (let c = 0; c < 72; c++) worstColor = Math.max(worstColor, Math.abs(t.color[c] - j.q[8 + c]), Math.abs(t.rcolor[c] - j.r[8 + c]));
    worstBits = Math.max(worstBits, hamming(new Uint32Array(t.rbits), new Uint32Array(j.r.slice(0, 8))));
    if (j.d < 0.01) selfOk++; // itself, or an identical duplicate image
  }
  console.log(`${imgs.length} images: worst bit difference ${worstBits}/256, worst colour difference ${worstColor}, Java index finds itself ${selfOk}/${imgs.length}`);
  const ok = worstBits <= 2 && worstColor <= 1 && selfOk === imgs.length;
  console.log(ok ? 'all passed' : 'FAILED');
  process.exit(ok ? 0 : 1);
})();
