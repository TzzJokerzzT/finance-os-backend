import { Module } from '@nestjs/common';
import { LEDGER_REPOSITORY } from './domain/ports/ledger.repository.js';
import { DrizzleLedgerRepository } from './infrastructure/persistence/drizzle-ledger.repository.js';

@Module({
  providers: [{ provide: LEDGER_REPOSITORY, useClass: DrizzleLedgerRepository }],
  exports: [LEDGER_REPOSITORY],
})
export class LedgerModule {}
