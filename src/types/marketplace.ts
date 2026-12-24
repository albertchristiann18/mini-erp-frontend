export type MarketplacePlatform = 'SHOPEE' | 'TIKTOK' | 'MANUAL'

export interface MarketplaceConnection {
  id: string
  company: string
  platform: MarketplacePlatform
  display_name: string
  is_active: boolean
  business_entity_id: string
  cash_account_id?: string | null
  shopee_seller_username: string
  shopee_shop_id: string | null
  tiktok_shop_id: string | null
  cdate: string
  udate: string
}

export interface MarketplaceConnectionFormData {
  platform: MarketplacePlatform
  display_name: string
  business_entity_id?: string
  is_active?: boolean
}
