// Read access to the outbox (research R-08). This feature counts an owner's rows and never
// writes or deletes one; the rows of another account are not touched (FR-021).
import { Injectable, inject } from '@angular/core';
import { SSPC_DB } from './sspc-db';

@Injectable({ providedIn: 'root' })
export class Outbox {
  private readonly db = inject(SSPC_DB);

  countFor(ownerId: string): Promise<number> {
    return this.db.outbox.where('ownerId').equals(ownerId).count();
  }
}
