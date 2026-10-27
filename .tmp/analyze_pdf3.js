const fs = require('fs');
const pdf = require('pdf-parse');

async function go() {
  const dataBuffer = fs.readFileSync('C:\\Users\\MY PC\\OneDrive\\Desktop\\Test Software\\apps\\api\\templates\\Engagement letter with detail.pdf');
  try {
    const data = await pdf(dataBuffer);
    fs.writeFileSync('output.txt', data.text);
  } catch(e) {
    fs.writeFileSync('output.txt', e.toString());
  }
}
go();
