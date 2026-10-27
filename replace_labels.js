const fs = require('fs');
const path = require('path');

const dir = 'C:/Users/MY PC/OneDrive/Desktop/Test Software/apps/web/src';

function walk(dir, done) {
  let results = [];
  fs.readdir(dir, function(err, list) {
    if (err) return done(err);
    let pending = list.length;
    if (!pending) return done(null, results);
    list.forEach(function(file) {
      file = path.resolve(dir, file);
      fs.stat(file, function(err, stat) {
        if (stat && stat.isDirectory()) {
          walk(file, function(err, res) {
            results = results.concat(res);
            if (!--pending) done(null, results);
          });
        } else {
          if (file.endsWith('.tsx') || file.endsWith('.ts')) {
            results.push(file);
          }
          if (!--pending) done(null, results);
        }
      });
    });
  });
}

walk(dir, function(err, results) {
  if (err) throw err;
  let count = 0;
  results.forEach(file => {
    let content = fs.readFileSync(file, 'utf8');
    let original = content;
    
    // Convert <label className="...uppercase..."> to professional style
    content = content.replace(/<label([^>]*)className=["']([^"']*uppercase[^"']*)["']([^>]*)>/g, (match, before, classNames, after) => {
      // Exclude mapping if it is somehow a special label like "Investor", "Subject", etc.
      // But standardizing to "text-sm font-medium text-text-primary mb-1 block" is safe for forms.
      let newClasses = classNames.replace(/text-xs|text-\[10px\]|uppercase|tracking-wider|tracking-widest|font-semibold|font-bold|text-text-secondary|opacity-60/g, '').replace(/\s+/g, ' ').trim();
      
      // Merge with the professional preset
      let finalClasses = `text-sm font-medium text-text-primary mb-1 block ${newClasses}`.trim();
      
      return `<label${before}className="${finalClasses}"${after}>`;
    });

    if (content !== original) {
      fs.writeFileSync(file, content);
      console.log('Updated labels in ' + file);
      count++;
    }
  });
  console.log(`Finished updating ${count} files.`);
});
