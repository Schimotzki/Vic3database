import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('docs', 'worklog', 'vic3-script-definition-inventory.json');
if (!fs.existsSync(root)) throw new Error(`missing inventory: ${root}`);
const inventory = JSON.parse(fs.readFileSync(root, 'utf8'));
if (inventory.schema !== 'vic3-script-definition-inventory/v1') throw new Error('unexpected inventory schema');
if (inventory.source.version !== '1.13.11') throw new Error('unexpected source version');
if (!Array.isArray(inventory.categories) || inventory.categories.length < 1) throw new Error('inventory has no categories');
const appeasement = inventory.categories.find((category) => category.name === 'political_lobby_appeasement');
if (!appeasement || appeasement.definitions.length < 40 || appeasement.fields.length < 2) throw new Error('single-line blocks are missing from political_lobby_appeasement inventory');
const terrain = inventory.categories.find((category) => category.name === 'terrain_manipulators');
if (!terrain || terrain.definitions.length < 11 || terrain.fields.length < 10) throw new Error('quoted dynamic keys are missing from terrain_manipulators inventory');
const dynamicNames = inventory.categories.find((category) => category.name === 'dynamic_country_names');
if (!dynamicNames || dynamicNames.definitions.length < 100 || dynamicNames.fields.filter((field) => field.path.includes('.dynamic_country_name.')).length < 100 || dynamicNames.definitions.some((definition) => definition.name === 'trigger')) throw new Error('scoped conditional blocks are missing from dynamic_country_names inventory');
const hierarchies = inventory.categories.find((category) => category.name === 'social_hierarchies');
if (!hierarchies?.fields.some((field) => field.path === 'british_indian_caste_system.pop_criteria')) throw new Error('block fields are missing from social_hierarchies inventory');
const namedColors = inventory.categories.find((category) => category.name === 'named_colors');
if (!namedColors || namedColors.definitions.length !== 4 || namedColors.fields.length < 150) throw new Error('typed color blocks are missing from named_colors inventory');
const terrainTypes = inventory.categories.find((category) => category.name === 'terrain');
if (!terrainTypes || terrainTypes.definitions.length !== 25) throw new Error('anonymous list blocks are missing from terrain inventory');
for (const category of inventory.categories) {
  if (!category.name || !Array.isArray(category.files) || !Array.isArray(category.definitions)) throw new Error(`invalid category: ${category.name}`);
  for (const definition of category.definitions) {
    if (!definition.name || !definition.file || !Number.isInteger(definition.line)) throw new Error(`invalid definition in ${category.name}`);
  }
  for (const field of category.fields ?? []) {
    if (!field.path || !field.file || !Number.isInteger(field.line) || !field.scope || field.evidence !== 'static-source') throw new Error(`invalid field: ${category.name}`);
  }
}
console.log(`script_definition_inventory: ok (${inventory.categories.length} categories, ${inventory.stats.definitions} definitions, ${inventory.stats.fields} fields)`);
