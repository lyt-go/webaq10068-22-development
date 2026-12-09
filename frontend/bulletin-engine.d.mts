export type EditorOnlyItem = { tag: string; text: string; chars: number };

export type BulletinProjection = {
  html: string;
  text: string;
  chars: number;
  fullChars: number;
  limit: number;
  fits: boolean;
  omitted: { text: string; chars: number }[];
  omittedChars: number;
  editorOnly: EditorOnlyItem[];
  editorOnlyChars: number;
  editorOnlyExcluded: string[];
};

export function projectBulletin(
  html: string,
  limit?: number | null,
  options?: { omitOptional?: boolean },
): BulletinProjection;

export function visitorDom(projection: BulletinProjection, articleId?: string): string;
export function fullText(html: string): string;
export function countChars(text: string): number;
export function isEditorOnlyNode(node: unknown): boolean;
export function isOptionalNode(node: unknown): boolean;
export function decodeEntities(text: string): string;
