import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { itemCatalog } from '../src/data/items';
import { materialCatalog } from '../src/data/materials';
import { processCatalog } from '../src/data/processes';
import { stationCatalog } from '../src/data/stations';

function loadSchema(name: string) {
  return JSON.parse(readFileSync(resolve('docs/contracts', name), 'utf8'));
}

const ajv = new Ajv2020({ allErrors: true, strict: false });

describe('contract schema compliance', () => {
  it('validates every material against material.schema.json', () => {
    const validate = ajv.compile(loadSchema('material.schema.json'));
    for (const material of materialCatalog) {
      expect(validate(material), JSON.stringify(validate.errors)).toBe(true);
    }
  });

  it('validates every item against item.schema.json', () => {
    const validate = ajv.compile(loadSchema('item.schema.json'));
    for (const item of itemCatalog) {
      expect(validate(item), JSON.stringify(validate.errors)).toBe(true);
    }
  });

  it('validates every process against process.schema.json', () => {
    const validate = ajv.compile(loadSchema('process.schema.json'));
    for (const process of processCatalog) {
      expect(validate(process), JSON.stringify(validate.errors)).toBe(true);
    }
  });

  it('validates every station against station.schema.json', () => {
    const validate = ajv.compile(loadSchema('station.schema.json'));
    for (const station of stationCatalog) {
      expect(validate(station), JSON.stringify(validate.errors)).toBe(true);
    }
  });

  it('keeps the strict core alloy processes in the catalog', () => {
    const bronze = processCatalog.find((process) => process.id === 'alloy_bronze');
    const steel = processCatalog.find((process) => process.id === 'alloy_steel');
    expect(bronze?.strict).toBe(true);
    expect(steel?.strict).toBe(true);
    expect(bronze?.inputs.map((input) => input.material)).toEqual(['copper', 'tin']);
    expect(steel?.inputs.map((input) => input.material)).toEqual(['iron', 'carbon']);
  });
});
