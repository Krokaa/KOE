import fs from 'fs';
import path from 'path';
import { User, Keo } from './types';

const dbPath = path.join(process.cwd(), 'database.json');

interface DatabaseSchema {
  users: User[];
  keos: Keo[];
}

const defaultData: DatabaseSchema = {
  users: [
    { id: 1, name: 'Ola Nordmann', role: 'TUE', company: 'Elektro AS', disciplines: ['Elektro'] },
    { id: 2, name: 'Kari Nilsen', role: 'UE', company: 'Rørlegger AS', disciplines: ['Rør'] },
    { id: 3, name: 'Per Hansen', role: 'TE', company: 'Hovedentreprenør AS' },
    { id: 4, name: 'Lise Jensen', role: 'BH', company: 'Statens Bygg' }
  ],
  keos: []
};

export function readDb(): DatabaseSchema {
  if (!fs.existsSync(dbPath)) {
    writeDb(defaultData);
    return defaultData;
  }
  try {
    const data = fs.readFileSync(dbPath, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading DB, returning default', error);
    return defaultData;
  }
}

export function writeDb(data: DatabaseSchema) {
  fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), 'utf-8');
}

