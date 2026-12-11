// The Events editor may save common details for the exact same Tournival.
// This cannot publish the listing, open bookings, move a registration, change
// payment settings, or write any sporting state.
const common='name start_date end_date location venue_id description event_category event_start_time event_end_time event_image_url event_image_position_x event_image_position_y event_image_zoom event_card_image_url event_card_position_x event_card_position_y event_card_zoom event_image_original_url event_image_source_type event_public_summary event_internal_info event_contact event_contact_phone event_contact_phone_hidden_until event_contact_phone_keep_private event_county event_country event_indoor_outdoor event_levels event_age_groups event_disciplines event_collaborators event_schedule event_eligibility event_player_info event_fees_cancellation event_source_url event_map_url event_latitude event_longitude'.split(' ');
export function tournivalDetailsPatch(source:Record<string,unknown>){
 return Object.fromEntries(common.filter(key=>Object.hasOwn(source,key)).map(key=>[key,source[key]]));
}
export function tournivalTimesValid(start:unknown,end:unknown){
 const a=String(start??'').slice(0,5),b=String(end??'').slice(0,5);
 const valid=(v:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
 return (!a&&!b)||(valid(a)&&valid(b)&&a<b);
}
