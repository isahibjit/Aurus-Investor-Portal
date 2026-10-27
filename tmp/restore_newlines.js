const fs = require('fs');
const path = 'c:\\Users\\MY PC\\OneDrive\\Desktop\\Test Software\\apps\\api\\src\\investors\\investors.controller.ts';

let content = fs.readFileSync(path, 'utf8');

// Replace literal '\n' characters with actual newlines
content = content.replace(/\\n/g, '\n');

fs.writeFileSync(path, content, 'utf8');
console.log('Successfully restored newlines in InvestorsController');
