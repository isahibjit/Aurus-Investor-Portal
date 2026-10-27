const fs = require('fs');
const pdfLib = require('pdf-lib');
const pdfParse = require('pdf-parse');

async function analyze() {
  const dataBuffer = fs.readFileSync('C:\\Users\\MY PC\\OneDrive\\Desktop\\Test Software\\apps\\api\\templates\\Engagement letter with detail.pdf');
  let output = "";
  try {
    const data = await pdfParse(dataBuffer);
    output += "--- RAW TEXT START ---\n" + data.text + "\n--- RAW TEXT END ---\n";
  } catch (e) {
    output += "Text parse error: " + e.message + "\n";
  }

  try {
    const pdfDoc = await pdfLib.PDFDocument.load(dataBuffer);
    const form = pdfDoc.getForm();
    const fields = form.getFields();
    output += "--- FORM FIELDS ---\n";
    fields.forEach(f => {
      output += `${f.getName()}: ${f.constructor.name}\n`;
    });
    output += "--- END FORM FIELDS ---\n";
  } catch (e) {
    output += "No AcroForm or error: " + e.message + "\n";
  }
  fs.writeFileSync('output.txt', output);
}

analyze();
