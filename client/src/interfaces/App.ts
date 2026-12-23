import { Model } from '.';

export interface NewApp {
  name: string;
  url: string;
  icon: string;
  isPublic: boolean;
  description: string;
  aliases?: string;
  group?: string;
}

export interface App extends Model, NewApp {
  orderId: number;
  isPinned: boolean;
  iconPath?: string | null;
}
