const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const fs = require('fs');

async function go() {
  const data = new Uint8Array(fs.readFileSync('C:\\Users\\MY PC\\OneDrive\\Desktop\\Test Software\\apps\\api\\templates\\Engagement letter with detail.pdf'));
  const doc = await pdfjs.getDocument({data}).promise;
  let text = '';
  for(let i=1; i<=doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map(item => item.str).join(' ') + '\n';
  }
  fs.writeFileSync('output.txt', text);
}
go().catch(console.error);
