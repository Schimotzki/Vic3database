const fs = require('fs');
const path = require('path');
const dbPath = path.join(__dirname, '..', 'database', 'state_regions.json');
const data = JSON.parse(fs.readFileSync(dbPath));
const withFlavor = data.filter(r => r.flavor_names && r.flavor_names.length > 0);
console.log('regions with flavor_names:', withFlavor.length);
if (withFlavor.length > 0) {
  const ex = withFlavor[0];
  console.log('key:', ex.key);
  console.log('flavor_names sample:', JSON.stringify(ex.flavor_names.slice(0, 2), null, 2));
}
