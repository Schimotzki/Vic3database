const fs = require('fs');
const path = require('path');

// Try mod data first, then vanilla
const files = [
  path.join(__dirname, '..', 'database', 'real_resources_1.15.0', 'countries.json'),
  path.join(__dirname, '..', 'database', 'vic3_1.15.0', 'countries.json'),
];

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const tags = ['HRE', 'PRC', 'UOM'];
  const found = data.filter(c => tags.includes(c.tag));
  console.log('From:', path.basename(path.dirname(file)));
  console.log(JSON.stringify(found.map(c => ({ tag: c.tag, loc: c.loc })), null, 2));
  break;
}

// Also check formable_countries
const formableFile = path.join(__dirname, '..', 'database', 'real_resources_1.15.0', 'formable_countries.json');
if (fs.existsSync(formableFile)) {
  const data = JSON.parse(fs.readFileSync(formableFile, 'utf8').replace(/^\uFEFF/, ''));
  const tags = ['HRE', 'PRC', 'UOM'];
  const found = data.filter(c => tags.includes(c.tag));
  console.log('\nFormable:');
  console.log(JSON.stringify(found.map(c => ({ tag: c.tag, loc: c.loc })), null, 2));
}
