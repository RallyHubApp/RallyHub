import assert from 'node:assert/strict';
import {tournivalDetailsPatch,tournivalTimesValid} from './tournivalDetails.ts';

Deno.test('Tournival common detail saves exclude all booking, payment, stage and sporting changes',()=>{
  const approved={name:'Club Tournival',start_date:'2027-01-03',event_start_time:'19:00',event_end_time:'22:00',venue_id:'venue',event_image_url:'https://example.test/one.png',event_card_zoom:1.2};
  assert.deepEqual(tournivalDetailsPatch({...approved,format:'Event',status:'In Progress',event_publish_status:'draft',
    event_public_visible:false,event_member_visible:false,event_booking_enabled:false,event_capacity:12,
    max_players:12,player_ids:[],event_fee_amount:21,event_registration_mode:'rallyhub',
    tournival_player_stage:'live',tournival_state:'now started',tournival_reserved_count:0}),approved);
});
Deno.test('scheduled times allow unset or a complete same-day window',()=>{
 for(const yes of [['',''],['19:00','22:00'],['19:00:00','22:00:00']])assert.equal(tournivalTimesValid(...yes as [string,string]),true);
 for(const no of [['19:00',''],['19:00','19:00'],['22:00','19:00'],['20:xyz','22:00']])assert.equal(tournivalTimesValid(...no as [string,string]),false);
});
