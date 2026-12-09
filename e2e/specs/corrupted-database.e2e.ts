import fs from 'node:fs';
import path from 'node:path';

import { $, expect } from '@wdio/globals';

import { CORRUPTED_DATABASE_BYTES } from '../wdio.conf.ts';

describe('banco de dados corrompido', () => {
  it('o aplicativo abre, explica o problema e não mostra a navegação', async () => {
    const alert = $('[role="alert"]');

    await expect(alert).toHaveText(expect.stringContaining('O Enredo não conseguiu iniciar'));
    await expect(alert).toHaveText(expect.stringContaining('O arquivo não foi alterado.'));
    await expect($('nav')).not.toBeExisting();
  });

  it('o arquivo original fica intacto', () => {
    const databasePath = path.join(process.env.ENREDO_DATA_DIR ?? '', 'app.db');

    expect(fs.readFileSync(databasePath).equals(CORRUPTED_DATABASE_BYTES)).toBe(true);
  });
});
