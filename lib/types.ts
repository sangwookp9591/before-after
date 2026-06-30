export type Plan = 'free' | 'pro';
export type CardStatus = 'queued' | 'normalize' | 'caption' | 'nsfw' | 'og' | 'ready' | 'failed';
export type NsfwStatus = 'pending' | 'safe' | 'flagged';
export type Visibility = 'public' | 'private';
export type SourceType = 'url' | 'upload';
export type AssetKind = 'before' | 'after' | 'og' | 'mp4' | 'before_2x' | 'after_2x' | 'og_clean';
export type Actor = { kind: 'user'; userId: string; plan: Plan } | { kind: 'anon'; ip: string };

export interface CardRow {
  id: string; slug: string; userId: string | null; title: string | null;
  sourceType: SourceType; beforeSource: string | null; afterSource: string | null;
  beforeKey: string | null; afterKey: string | null; ogKey: string | null; mp4Key: string | null;
  beforeHash: string | null; afterHash: string | null;
  viewport: { w: number; h: number; dpr: number; device?: string } | null; handlePos: number | null;
  visibility: Visibility; planAtCreation: Plan; hasWatermark: boolean; privateToken: string | null;
  aiStatus: string | null; aiHeadline: string | null; aiChanges: string[] | null; aiTweet: string | null;
  nsfwStatus: NsfwStatus; status: CardStatus; errorCode: string | null;
  orgId: string | null; collectionId: string | null;
  createdAt: Date; updatedAt: Date;
}
