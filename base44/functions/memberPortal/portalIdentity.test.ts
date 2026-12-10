import { buildPortalHeaderPhoto, readPortalPhotoSettings, resolvePortalIdentity } from './portalIdentity.ts';

const actor={id:'signed-in-fixture',email:'fixture@example.test',active_tenant_id:'tenant-one',active_club_id:'club-one'};
function equal(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Got '+JSON.stringify(a)+'; expected '+JSON.stringify(b));}
function linkedProfile(hasPhoto:boolean){const reads:string[]=[];return {
  reads,
  first:async(entity:string,filters:Array<Record<string,any>>)=>{
    reads.push(entity);
    if(entity==='Player'){equal(filters[0],{user_id:actor.id,tenant_id:'tenant-one',club_id:'club-one'});return {id:'player',person_id:'person',avatar_url:hasPhoto?'https://example.test/player.webp':null};}
    if(entity==='Person')return {id:'person',profile_photo_url:hasPhoto?'https://example.test/person.webp':null,mobile:'not-returned',emergency_contact_name:'not-returned'};
    if(entity==='ClubMembership')return {id:'membership'};
    if(entity==='ProfilePhotoSetting'){equal(filters[0],{user_id:actor.id,tenant_id:'tenant-one',club_id:'club-one'});return {position_x:25,position_y:42,zoom:1.4};}
    throw Error('Unexpected read: '+entity);
  }
};}
Deno.test('header returns only the owner photo and crop, without roster, club or tournament reads',async()=>{
  const {first,reads}=linkedProfile(true);
  equal(await buildPortalHeaderPhoto(first,actor),{url:'https://example.test/person.webp',positionX:25,positionY:42,zoom:1.4});
  equal(reads,['Player','Person','ProfilePhotoSetting']);
});
Deno.test('a member without a photo needs no crop lookup',async()=>{
  const {first,reads}=linkedProfile(false);
  equal(await buildPortalHeaderPhoto(first,actor),{url:null,positionX:50,positionY:50,zoom:1});
  equal(reads,['Player','Person']);
});
Deno.test('full profile still resolves the membership and identical crop',async()=>{
  const {first,reads}=linkedProfile(true);
  const identity=await resolvePortalIdentity(first,actor);
  equal(identity.member.id,'membership');
  equal(await readPortalPhotoSettings(first,actor,identity),{positionX:25,positionY:42,zoom:1.4});
  equal(reads,['Player','Person','ClubMembership','ProfilePhotoSetting']);
});
Deno.test('legacy member-to-player fallback still supplies the photo',async()=>{
  const reads:string[]=[];
  const oldActor={id:'old-user',email:'OLD@EXAMPLE.TEST'};
  const first=async(entity:string,filters:Array<Record<string,any>>)=>{
    reads.push(entity);
    if(entity==='Player'&&filters[0].id==='legacy-player')return {id:'legacy-player',avatar_url:'https://example.test/legacy.webp'};
    if(entity==='Member')return {id:'legacy-member',player_id:'legacy-player',tenant_id:'legacy-tenant',club_id:'legacy-club'};
    if(entity==='ProfilePhotoSetting') {
      equal(filters[0],{user_id:oldActor.id,tenant_id:'legacy-tenant',club_id:'legacy-club'});
      return null;
    }
    return null;
  };
  equal(await buildPortalHeaderPhoto(first,oldActor),{url:'https://example.test/legacy.webp',positionX:50,positionY:50,zoom:1});
  equal(reads,['Player','Person','ClubMembership','Member','Player','ProfilePhotoSetting']);
});
