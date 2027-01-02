import { ResourceCategory, ResourceStatus } from '../../db/schema';
import { AttachmentView } from '../storage/storage.types';

export interface ResourceItem {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  url: string | null;
  category: ResourceCategory;
  status: ResourceStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  pinned: boolean;
  pinnedAt: string | null;
  tags: string[];
  creatorId: string;
  creatorName: string;
  creatorUsername: string;
  attachment: AttachmentView | null;
  createdAt: string;
  updatedAt: string;
}

export type ResourceDetail = ResourceItem;
