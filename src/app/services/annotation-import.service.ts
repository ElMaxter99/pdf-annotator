import { Injectable, inject } from '@angular/core';
import { FontCatalogService } from '../fonts/font-catalog.service';
import type { PageAnnotations, PageField } from '../models/annotation.model';
import { normalizeColor } from '../utils/color.utils';
import {
  extractPagesCollection,
  normalizeFieldDecimals,
  normalizeFieldText,
  normalizeFieldType,
  sanitizeOptionalAppender,
} from '../utils/annotation-fields.utils';
import { JsonShapeError } from '../utils/json-text.utils';
import { parseLooseJson } from '../utils/loose-json';
import { toFiniteNumber } from '../utils/number.utils';
import { sanitizeDateFormat } from '../utils/date-format.utils';

/** What looked wrong in imported data. Nothing here changes the imported result. */
export interface ImportReport {
  /** Pages ignored because of a bad `num` or a missing `fields` list. */
  skippedPages: number;
  /** Entries ignored because they are not objects, lack numeric x/y, or have no content. */
  skippedFields: number;
  /** Font sizes outside the 8–72 range the editor allows. */
  fontSizeOutOfRange: number;
  /** Opacities outside 0.1–1. */
  opacityOutOfRange: number;
  /** Date fields whose `dateFormat` was not usable (the default DD/MM/YYYY is used instead). */
  invalidDateFormat: number;
}

export function emptyImportReport(): ImportReport {
  return { skippedPages: 0, skippedFields: 0, fontSizeOutOfRange: 0, opacityOutOfRange: 0, invalidDateFormat: 0 };
}

export function hasImportIssues(report: ImportReport): boolean {
  return Object.values(report).some((count) => count > 0);
}

/** Turns arbitrary (possibly hand-written) JSON into well-formed annotations. */
@Injectable({ providedIn: 'root' })
export class AnnotationImportService {
  private readonly fontCatalog = inject(FontCatalogService);

  /**
   * Parses annotation JSON text (loose syntax allowed) and normalises it. Throws the parser's error
   * for invalid syntax and `JsonShapeError` when there is no pages collection.
   */
  importFromText(
    text: string,
    prepareField: (field: PageField) => PageField,
  ): { pages: PageAnnotations[]; report: ImportReport } {
    const report = emptyImportReport();
    const pages = this.normalizeImportedCoordinates(parseLooseJson(text), prepareField, report);
    if (pages === null) {
      throw new JsonShapeError();
    }
    return { pages, report };
  }

  /**
   * Returns `null` when the data has no pages collection. Invalid pages/fields are skipped.
   * `prepareField` finishes each field (defaults, sanitising) the same way stored fields are.
   */
  normalizeImportedCoordinates(
    data: unknown,
    prepareField: (field: PageField) => PageField,
    report: ImportReport = emptyImportReport()
  ): PageAnnotations[] | null {
    const pagesData = extractPagesCollection(data);
    if (!Array.isArray(pagesData)) {
      return null;
    }

    const globalFontSize = Array.isArray(data)
      ? null
      : toFiniteNumber((data as { fontSize?: unknown }).fontSize);
    const defaultFontSize = globalFontSize && globalFontSize > 0 ? globalFontSize : 14;

    const normalized: PageAnnotations[] = [];

    for (const rawPage of pagesData) {
      if (!rawPage || typeof rawPage !== 'object') {
        report.skippedPages += 1;
        continue;
      }

      const pageNum = toFiniteNumber((rawPage as { num?: unknown }).num);
      if (!pageNum || !Number.isInteger(pageNum) || pageNum < 1) {
        report.skippedPages += 1;
        continue;
      }

      const rawFields = (rawPage as { fields?: unknown }).fields;
      if (!Array.isArray(rawFields)) {
        report.skippedPages += 1;
        continue;
      }

      const fields: PageField[] = [];

      for (const rawField of rawFields) {
        if (!rawField || typeof rawField !== 'object') {
          report.skippedFields += 1;
          continue;
        }

        const { x, y, mapField, fontSize, color, value, type, decimals, appender, dateFormat } =
          rawField as Record<string, unknown>;

        const normalizedType = normalizeFieldType(type);
        const normalizedValue = normalizeFieldText(value);
        const normalizedMapField = normalizeFieldText(mapField) ?? normalizedValue;
        const normalizedX = toFiniteNumber(x);
        const normalizedY = toFiniteNumber(y);

        if (normalizedX === null || normalizedY === null) {
          report.skippedFields += 1;
          continue;
        }

        if (
          normalizedMapField === null &&
          normalizedValue === null &&
          normalizedType !== 'check' &&
          normalizedType !== 'radio'
        ) {
          report.skippedFields += 1;
          continue;
        }

        const ownFontSize = toFiniteNumber(fontSize);
        const normalizedFontSize = ownFontSize && ownFontSize > 0 ? ownFontSize : defaultFontSize;
        if (ownFontSize !== null && (ownFontSize < 8 || ownFontSize > 72)) {
          report.fontSizeOutOfRange += 1;
        }
        const normalizedColor =
          typeof color === 'string' && color.trim() ? color.trim() : '#000000';

        const normalizedField: PageField = {
          x: Math.round(normalizedX * 100) / 100,
          y: Math.round(normalizedY * 100) / 100,
          mapField: normalizedMapField ?? '',
          fontSize: Math.round(normalizedFontSize * 100) / 100,
          color: normalizeColor(normalizedColor),
          type: normalizedType,
        };

        if (normalizedValue !== null) {
          normalizedField.value = normalizedValue;
        }

        if (normalizedType === 'number') {
          const normalizedDecimals = normalizeFieldDecimals(decimals);
          if (normalizedDecimals !== undefined) {
            normalizedField.decimals = normalizedDecimals;
          }
          const normalizedAppender = sanitizeOptionalAppender(appender);
          if (normalizedAppender !== undefined) {
            normalizedField.appender = normalizedAppender;
          }
        }

        if (normalizedType === 'date') {
          const normalizedDateFormat = sanitizeDateFormat(dateFormat);
          if (normalizedDateFormat !== undefined) {
            normalizedField.dateFormat = normalizedDateFormat;
          } else if (dateFormat !== undefined && dateFormat !== null && dateFormat !== '') {
            report.invalidDateFormat += 1;
          }
        }

        const rawOpacity = (rawField as { opacity?: unknown }).opacity;
        const numericOpacity = toFiniteNumber(rawOpacity);
        if (numericOpacity !== null && (numericOpacity < 0.1 || numericOpacity > 1)) {
          report.opacityOutOfRange += 1;
        }
        const rawBackground = (rawField as { backgroundColor?: unknown }).backgroundColor;
        const fontCandidates = this.fontCatalog.collectFontFamilyCandidates(rawField as Record<string, unknown>);

        const flag = (value: unknown) => value === true || value === 'true';
        // Internal mark of the fields the AI wrote (never in JSON or PDF): it survives a restore of the batch.
        const rawAiId = (rawField as { aiId?: unknown }).aiId;
        const aiId =
          typeof rawAiId === 'string' && /^[\w.:-]{1,80}$/.test(rawAiId) ? rawAiId : undefined;
        const styledField = prepareField({
          ...normalizedField,
          locked: flag((rawField as { locked?: unknown }).locked),
          hidden: flag((rawField as { hidden?: unknown }).hidden),
          fontFamily: this.fontCatalog.resolveImportedFontFamily(...fontCandidates),
          opacity: rawOpacity as number | string | undefined,
          backgroundColor: typeof rawBackground === 'string' ? rawBackground : undefined,
          ...(aiId ? { aiId } : {}),
        } as PageField);

        fields.push(styledField);
      }

      if (fields.length) {
        normalized.push({ num: pageNum, fields });
      }
    }

    normalized.sort((a, b) => a.num - b.num);
    return normalized;
  }
}
