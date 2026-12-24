export type MarketplacePlatform = 'SHOPEE' | 'TIKTOK'

export interface MarketplaceConnection {
  id: string
  company: string
  platform: MarketplacePlatform | 'MANUAL'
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
