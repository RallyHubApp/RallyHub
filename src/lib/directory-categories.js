import { base44 } from '@/api/base44Client';

export const DIRECTORY_CATEGORY_FALLBACK = [
  { key:'club', label:'Club / place to play', pluralLabel:'Clubs & places to play', active:true, sortOrder:10, clubFirst:true, locationMode:'county', showPublicFilter:true, showListingForm:true, allowPlayerNotifications:true, commercialListing:false, entitlementMode:'free' },
  { key:'tournaments_events', label:'Tournament / event organiser', pluralLabel:'Tournaments & events', active:true, sortOrder:20, clubFirst:false, locationMode:'service_area', showPublicFilter:true, showListingForm:true, allowPlayerNotifications:true, commercialListing:false, entitlementMode:'free' },
  { key:'coaching', label:'Coach / coaching', pluralLabel:'Coaching', active:true, sortOrder:30, clubFirst:false, locationMode:'service_area', showPublicFilter:true, showListingForm:true, allowPlayerNotifications:true, commercialListing:false, entitlementMode:'free' },
  { key:'holidays', label:'Pickleball holiday / experience', pluralLabel:'Pickleball holidays & experiences', active:true, sortOrder:40, clubFirst:false, locationMode:'service_area', showPublicFilter:true, showListingForm:true, allowPlayerNotifications:true, commercialListing:true, entitlementMode:'free' },
  { key:'equipment', label:'Equipment / supplier', pluralLabel:'Equipment & suppliers', active:true, sortOrder:50, clubFirst:false, locationMode:'none', showPublicFilter:true, showListingForm:true, allowPlayerNotifications:true, commercialListing:true, entitlementMode:'free' },
  { key:'other', label:'Other pickleball service', pluralLabel:'Other pickleball services', active:true, sortOrder:90, clubFirst:false, locationMode:'service_area', showPublicFilter:false, showListingForm:true, allowPlayerNotifications:false, commercialListing:true, entitlementMode:'free' },
];

let categoryCache = null;
let categoryFlight = null;
let categoryGeneration = 0;
export function invalidateDirectoryCategoryCache(){
  categoryGeneration++;
  categoryCache=null;
  categoryFlight=null;
}
export function loadDirectoryCategories(){
  if(categoryCache&&categoryCache.expiresAt>Date.now())return Promise.resolve(categoryCache.rows);
  if(categoryFlight)return categoryFlight;
  const generation=categoryGeneration;
  categoryFlight=base44.functions.invoke('directoryCategory',{action:'public_list'}).then(res=>{
    if(!res.data?.success||res.data.error)throw new Error('Directory categories unavailable');
    const rows=Array.isArray(res.data.categories)&&res.data.categories.length?res.data.categories:DIRECTORY_CATEGORY_FALLBACK;
    if(generation===categoryGeneration)categoryCache={rows,expiresAt:Date.now()+30_000};
    return rows;
  }).catch(()=>DIRECTORY_CATEGORY_FALLBACK).finally(()=>{if(generation===categoryGeneration)categoryFlight=null;});
  return categoryFlight;
}

export const isClubCategory = category => category?.clubFirst === true || category?.locationMode === 'county' || category?.key === 'club';
