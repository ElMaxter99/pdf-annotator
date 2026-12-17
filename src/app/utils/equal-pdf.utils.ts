/** PDFs idénticos del lote (P-244): reglas puras para agruparlos y decidir qué se copia. */
import type { PageAnnotations } from '../models/annotation.model';
import type { BatchItem } from '../models/batch.model';
import { countFields } from './template-update.utils';

export type EqualSide = 'a' | 'b';

/** Con qué PDF se trabaja una fila: con la versión B si la tiene y, si no, con el A. */
export function workSide(item: Pick<BatchItem, 'bPdf'>): EqualSide {
  return item.bPdf ? 'b' : 'a';
}

/**
 * Anotaciones del PDF con el que se trabaja: las de B si hay B y, si no, lo último que guardó el editor
 * (`bPages`) o, en su defecto, la plantilla de A. Es lo mismo que abre el editor.
 */
export function workPages(item: Pick<BatchItem, 'bPdf' | 'bPages' | 'aPages'>): PageAnnotations[] {
  return item.bPdf ? (item.bPages ?? []) : (item.bPages ?? item.aPages);
}

/** Clave de igualdad: el mismo lado y la misma huella. Un A nunca es «igual» a un B. */
export function equalKey(side: EqualSide, hash: string | null): string | null {
  return hash ? `${side}:${hash}` : null;
}

export interface EqualEntry {
  readonly id: string;
  /** `null` mientras la huella no está calculada o no se pudo calcular. */
  readonly key: string | null;
  readonly fields: number;
}

export interface EqualFamily {
  readonly key: string;
  /** Posición de la familia (da su color). */
  readonly index: number;
  readonly ids: readonly string[];
  /** El miembro con más campos (el primero si empatan); `null` si ninguno tiene campos. */
  readonly donorId: string | null;
  /** Miembros sin campos a los que se puede copiar desde el donante. */
  readonly missingIds: readonly string[];
}

/** Familias de PDFs idénticos (dos o más), en el orden en que aparece su primer miembro. */
export function buildFamilies(entries: readonly EqualEntry[]): EqualFamily[] {
  const byKey = new Map<string, EqualEntry[]>();
  for (const entry of entries) {
    if (!entry.key) {
      continue;
    }
    const list = byKey.get(entry.key);
    if (list) {
      list.push(entry);
    } else {
      byKey.set(entry.key, [entry]);
    }
  }
  const families: EqualFamily[] = [];
  for (const [key, members] of byKey) {
    if (members.length < 2) {
      continue;
    }
    let donor: EqualEntry | null = null;
    for (const member of members) {
      if (member.fields > 0 && (!donor || member.fields > donor.fields)) {
        donor = member;
      }
    }
    families.push({
      key,
      index: families.length,
      ids: members.map((member) => member.id),
      donorId: donor?.id ?? null,
      missingIds: donor ? members.filter((member) => member.fields === 0).map((m) => m.id) : [],
    });
  }
  return families;
}

export interface EqualCopy {
  readonly targetId: string;
  readonly donorId: string;
}

export interface EqualCopyPlan {
  readonly copies: readonly EqualCopy[];
  /** Elegidos que no se copian: sin igual, sin donante o con campos propios. */
  readonly skipped: number;
}

/** De los PDFs elegidos, a cuáles se les copia y desde cuál. Nunca pisa campos existentes. */
export function planEqualCopy(
  families: readonly EqualFamily[],
  chosenIds: readonly string[],
): EqualCopyPlan {
  const copies: EqualCopy[] = [];
  for (const id of chosenIds) {
    const family = families.find((f) => f.ids.includes(id));
    if (family?.donorId && family.missingIds.includes(id)) {
      copies.push({ targetId: id, donorId: family.donorId });
    }
  }
  return { copies, skipped: chosenIds.length - copies.length };
}

/** Copia profunda de unas anotaciones sin la marca interna de la IA (nunca viaja al otro PDF). */
export function cloneForCopy(pages: readonly PageAnnotations[]): PageAnnotations[] {
  return pages.map((page) => ({
    num: page.num,
    fields: page.fields.map(({ aiId: _aiId, ...field }) => ({ ...field })),
  }));
}

export { countFields };
