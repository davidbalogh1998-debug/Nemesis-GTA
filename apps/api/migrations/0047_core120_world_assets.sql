-- CORE 12.0 – a Hungarian World grafikai eszközei a központi Asset Engine-ben (HW- előtag, új kategóriák)
ALTER TABLE asset_registry DROP CONSTRAINT asset_registry_id_check;
ALTER TABLE asset_registry ADD CONSTRAINT asset_registry_id_check CHECK (id ~ '^H[UW]-[A-Z0-9_-]{3,60}$');
ALTER TABLE asset_registry DROP CONSTRAINT asset_registry_category_check;
ALTER TABLE asset_registry ADD CONSTRAINT asset_registry_category_check CHECK (category IN ('BRAND_LOGO','EMBLEM','LIVERY','PLATE','UNIFORM','WORKWEAR','VEHICLE_LOCALIZATION','FIVEM_RESOURCE','DOCUMENT',
  'INSTITUTION_LOGO','INSTITUTION_SIGN','INSTITUTION_SIGNSET','BUSINESS_SIGN','AD_GRAPHIC','TRAFFIC_SIGN','STREET_SIGN','MAP_ICON','CONVERSION'));
