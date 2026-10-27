const fs = require('fs');
const pdfLib = require('pdf-lib');
const pdfParse = require('pdf-parse');

async function analyze() {
  const dataBuffer = fs.readFileSync('C:\\Users\\MY PC\\OneDrive\\Desktop\\Test Software\\apps\\api\\templates\\Engagement letter Template.pdf');
  
  try {
    const data = await pdfParse(dataBuffer);
    console.log("--- RAW TEXT START ---");
    console.log(data.text);
    console.log("--- RAW TEXT END ---");
  } catch (e) {
    console.error("Text parse error:", e);
  }

  try {
    const pdfDoc = await pdfLib.PDFDocument.load(dataBuffer);
    const form = pdfDoc.getForm();
    const fields = form.getFields();
    console.log("--- FORM FIELDS ---");
    fields.forEach(f => {
      console.log(`${f.getName()}: ${f.constructor.name}`);
    });
    console.log("--- END FORM FIELDS ---");
  } catch (e) {
    console.log("No AcroForm or error:", e.message);
  }
}

analyze();
