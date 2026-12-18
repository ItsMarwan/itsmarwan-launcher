export type CalloutTone = 'tip' | 'warn' | 'note';

export type CalloutBlock = { type: 'callout'; tone: CalloutTone; title?: string; body: string };

export type Block = { type: 'steps'; title?: string; items: string[] } | CalloutBlock;
