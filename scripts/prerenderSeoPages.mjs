import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@base44/sdk';
import { rallyhubShareForPath } from '../src/lib/rallyhubShare.js';
import { DIRECTORY_CATEGORY_PATHS } from '../src/lib/directory-category-paths.js';
import { publicDirectoryListingAllowed } from '../base44/shared/directoryPublicationPolicy.mjs';

const root=process.cwd();
const dist=path.join(root,'dist');
const site='https://rallyhub.ie';
const template=fs.readFileSync(path.join(dist,'index.html'),'utf8');
const { directoryClubs:seedClubs=[] }=await import(pathToFileURL(path.join(root,'src/data/directorySeed.js')).href);

// Keep search-engine HTML aligned with the public directory and sitemap.
const base44=createClient({appId:'6a01dc00702b7dd2a2978c28'});
let publicState={};
try {
 const response=await base44.functions.invoke('directoryListingProfile',{action:'public_list'});
 if(response?.data?.error)throw new Error(response.data.error);
 if(!response?.data?.listings || typeof response.data.listings!=='object' || Array.isArray(response.data.listings))throw new Error('Invalid directory feed');
 publicState=response.data.listings;
} catch(error) {
 console.warn('Public directory feed unavailable during build; retaining seed-based public pages:',error?.message||error);
}
const seedSlugs=new Set(seedClubs.map(club=>club.slug));
const directoryClubs=[
  ...seedClubs.map(club=>{
    const profile=publicState[club.slug]?.profile;
    return profile?{...club,...profile,slug:club.slug,venues:Array.isArray(profile.venues)?profile.venues:club.venues}:club;
  }),
  ...Object.entries(publicState)
    .filter(([slug,state])=>!seedSlugs.has(slug) && state?.base)
    .map(([slug,state])=>({
      ...state.base,...(state.profile||{}),slug,
      venues:Array.isArray(state.profile?.venues)?state.profile.venues:(state.base.venues||[]),
      sessions:Array.isArray(state.profile?.sessions)?state.profile.sessions:(state.base.sessions||[]),
    })),
];
const publicListings=directoryClubs.filter(publicDirectoryListingAllowed);
const publicClubs=publicListings.filter(listing=>(listing.listingType||listing.listing_type||'club')==='club');
const enc=value=>encodeURIComponent(String(value||''));
const providerType=listing=>String(listing.listingType||listing.listing_type||'club').toLowerCase();
const providerLabel=listing=>({coach:'Pickleball coach',equipment:'Pickleball equipment supplier',supplier:'Pickleball supplier',holiday:'Pickleball holiday provider',event_organiser:'Pickleball event organiser',event:'Pickleball event organiser'})[providerType(listing)]||'Pickleball directory provider';
const countySlug=county=>String(county||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const esc=value=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c');
const venuePath=(club,venue)=>`/pickleball-venues/${encodeURIComponent(club.slug)}/${encodeURIComponent(venue.id)}`;

// Keep generated SEO titles readable while respecting the 60-character dashboard limit.
// For long club/venue titles remove secondary clauses first; retain the RallyHub suffix.
function fitTitle(title) {
  if (title.length <= 60) return title;
  const parts = title.split(' | ');
  const compact = parts.length > 2 ? `${parts[0]} | RallyHub` : title;
  if (compact.length <= 60) return compact;
  const suffix = ' | RallyHub';
  const first = compact.endsWith(suffix) ? compact.slice(0, -suffix.length) : compact;
  const budget = 60 - suffix.length;
  const candidate = first.slice(0, budget);
  const cut = candidate.lastIndexOf(' ');
  return `${(cut > Math.floor(budget * 0.7) ? candidate.slice(0, cut) : candidate).replace(/[\s,;:–—-]+$/, '')}${suffix}`;
}
function fitDescription(description) {
  if (description.length <= 160) return description;
  const candidate = description.slice(0, 157);
  return `${candidate.slice(0, candidate.lastIndexOf(' ')).replace(/[.,;: ]+$/, '')}...`;
}
function inject(route,{title,description,body,schema=[],robots='index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'}){
  title = fitTitle(title);
  description = fitDescription(description);
  const canonical=`${site}${route==='/'?'':route}`;
  const approvedShare = rallyhubShareForPath(route);
  const sharedTitle = approvedShare?.title || title;
  const sharedDescription = approvedShare?.description || description;
  const sharedImage=approvedShare?.image ? site+approvedShare.image : null;
  const imageMetadata=sharedImage?[
    '<meta property="og:image:alt" content="'+esc(approvedShare.imageAlt)+'" />',
    '<meta property="og:image:width" content="'+esc(approvedShare.imageWidth)+'" />',
    '<meta property="og:image:height" content="'+esc(approvedShare.imageHeight)+'" />',
  ].join('\n    '):'';
  let html=template
    .replace(/<title>[\s\S]*?<\/title>/i,`<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/i,`<meta name="description" content="${esc(description)}" />`)
    .replace(/<meta property="og:title"[^>]*>/i,`<meta property="og:title" content="${esc(sharedTitle)}" />`)
    .replace(/<meta property="og:description"[^>]*>/i,`<meta property="og:description" content="${esc(sharedDescription)}" />`)
    .replace(/<meta property="og:url"[^>]*>/i,`<meta property="og:url" content="${esc(canonical)}" />`)
    .replace(/<meta property="og:image"[^>]*>/i,tag=>sharedImage?`<meta property="og:image" content="${esc(sharedImage)}" />`:tag)
    .replace(/<meta name="twitter:image"[^>]*>/i,tag=>sharedImage?`<meta name="twitter:image" content="${esc(sharedImage)}" />`:tag)
    .replace(/<meta name="twitter:title"[^>]*>/i,`<meta name="twitter:title" content="${esc(sharedTitle)}" />`)
    .replace(/<meta name="twitter:description"[^>]*>/i,`<meta name="twitter:description" content="${esc(sharedDescription)}" />`)
    .replace('</head>',`    <link rel="canonical" href="${esc(canonical)}" />\n    <meta name="robots" content="${esc(robots)}" />\n    ${imageMetadata}\n${schema.filter(Boolean).map(item=>`    <script type="application/ld+json">${json(item)}</script>`).join('\n')}\n  </head>`)
    .replace('<div id="root"></div>',`<div id="root"><main data-rallyhub-prerendered="true" style="max-width:1100px;margin:40px auto;padding:0 20px;font-family:Arial,sans-serif;color:#07184c;line-height:1.55">${body}</main></div>`);
  const target=route==='/'?path.join(dist,'index.html'):path.join(dist,...route.split('/').filter(Boolean),'index.html');
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,html);
}

const counties=[...new Set(publicClubs.map(c=>c.county).filter(Boolean))].sort();
const directorySchema={
  '@context':'https://schema.org','@type':'CollectionPage',name:'RallyHub Irish Pickleball Club Directory',url:`${site}/directory`,
  description:`Find pickleball clubs, venues and weekly sessions across Ireland on RallyHub.`,
  mainEntity:{'@type':'ItemList',numberOfItems:publicListings.length,itemListElement:publicListings.map((club,index)=>({'@type':'ListItem',position:index+1,name:club.name,url:`${site}/directory/${club.slug}`}))}
};
const websiteSchema={
  '@context':'https://schema.org','@type':'WebSite',name:'RallyHub',url:site,inLanguage:'en-IE',
  description:'RallyHub helps people find pickleball clubs, venues, sessions and events across Ireland and provides club and competition management tools.'
};

inject('/directory',{
  title:'Pickleball Clubs in Ireland | RallyHub Club Directory',
  description:`Find ${publicClubs.length} pickleball club listings, venues and weekly sessions across Ireland. Search by county, club, venue and playing day on RallyHub.`,
  schema:[websiteSchema,directorySchema],
  body:`<h1>Pickleball clubs and places to play in Ireland</h1><p>RallyHub is an all-Ireland pickleball directory covering clubs, venues and weekly playing sessions. Browse by county or open a club listing for current playing information.</p><h2>Browse pickleball by county</h2><ul>${counties.map(c=>`<li><a href="/pickleball-clubs/${countySlug(c)}">Pickleball clubs in ${esc(c)}</a></li>`).join('')}</ul><h2>Irish pickleball clubs</h2><ul>${publicListings.map(c=>`<li><a href="/directory/${encodeURIComponent(c.slug)}">${esc(c.name)}</a> — County ${esc(c.county)}</li>`).join('')}</ul>`
});

for(const category of DIRECTORY_CATEGORY_PATHS){
  const listings=publicListings.filter(item=>{
    const type=providerType(item);
    return (category.key==='coaching' && type==='coach') || (category.key==='tournaments_events' && ['tournaments_events','event_organiser','event'].includes(type)) || (category.key==='holidays' && ['holidays','holiday'].includes(type)) || (category.key==='equipment' && ['equipment','supplier'].includes(type)) || (category.key==='club' && type==='club') || (category.key==='other' && type==='other');
  });
  const route=`/directory/category/${category.slug}`;
  const schema={'@context':'https://schema.org','@type':'CollectionPage',name:category.title,url:`${site}${route}`,description:category.description,mainEntity:{'@type':'ItemList',numberOfItems:listings.length,itemListElement:listings.map((listing,index)=>({'@type':'ListItem',position:index+1,name:listing.name,url:`${site}/directory/${enc(listing.slug)}`}))}};
  inject(route,{title:`${category.title} | RallyHub`,description:category.description,schema:[schema],body:`<nav><a href="/directory">All RallyHub Directory listings</a></nav><h1>${esc(category.title)}</h1><p>${esc(category.description)}</p><nav>${DIRECTORY_CATEGORY_PATHS.map(c=>`<a style="margin-right:15px" href="/directory/category/${c.slug}">${esc(c.title)}</a>`).join('')}</nav><h2>Browse listings</h2><ul>${listings.map(listing=>`<li><a href="/directory/${enc(listing.slug)}">${esc(listing.name)}</a></li>`).join('')}</ul>`});
}

for(const county of counties){
  const clubs=publicClubs.filter(c=>c.county===county);
  const venues=clubs.flatMap(c=>(c.venues||[]).map(v=>({club:c,venue:v})));
  const sessions=clubs.reduce((sum,c)=>sum+(c.sessions?.length||0),0);
  const description=`Find ${clubs.length} pickleball club${clubs.length===1?'':'s'} and ${venues.length} venue${venues.length===1?'':'s'} in County ${county}. View weekly sessions, maps and club contact details on RallyHub.`;
  const schema={
    '@context':'https://schema.org','@type':'CollectionPage',name:`Pickleball clubs in County ${county}`,url:`${site}/pickleball-clubs/${countySlug(county)}`,description,
    mainEntity:{'@type':'ItemList',numberOfItems:clubs.length,itemListElement:clubs.map((club,index)=>({'@type':'ListItem',position:index+1,name:club.name,url:`${site}/directory/${club.slug}`}))}
  };
  inject(`/pickleball-clubs/${countySlug(county)}`,{
    title:`Pickleball Clubs in ${county} | RallyHub Ireland`,description,schema:[schema],
    body:`<nav><a href="/directory">Irish Pickleball Directory</a></nav><h1>Pickleball clubs in ${esc(county)}</h1><p>${esc(description)}</p><p>${sessions?`${sessions} weekly sessions are currently listed across these clubs.`:'Session information is being added as clubs verify their listings.'}</p><h2>Clubs</h2>${clubs.map(club=>`<article><h3><a href="/directory/${encodeURIComponent(club.slug)}">${esc(club.name)}</a></h3><p>${esc(club.description||`Pickleball club in County ${county}.`)}</p>${club.venues?.length?`<p>Venues: ${club.venues.map(v=>`<a href="${venuePath(club,v)}">${esc(v.shortName||v.name)}</a>`).join(', ')}</p>`:''}</article>`).join('')}`
  });
}

for(const club of publicListings){
  const type=providerType(club);
  if(type!=='club'){
    const label=providerLabel(club);
    const location=[club.town,club.county].filter(Boolean).join(', ');
    const overview=String(club.description||'').trim();
    const description=overview&&overview.length>=60?overview:`Find information about ${club.name}, a ${label.toLowerCase()}${location?' in '+location:''}, on the RallyHub Directory.`;
    const schema={'@context':'https://schema.org','@type':type==='coach'?'Person':'Organization',name:club.name,url:`${site}/directory/${enc(club.slug)}`,description,
      ...(type==='coach'?{jobTitle:'Pickleball coach'}:{description}),
      ...(location?{areaServed:{'@type':'Place',name:location}}:{})};
    inject(`/directory/${club.slug}`,{
      title:`${club.name} | ${label} | RallyHub`,description,schema:[schema],
      body:`<nav><a href="/directory">Irish Pickleball Directory</a></nav><h1>${esc(club.name)}</h1><p><strong>${esc(label)}</strong>${location?' — '+esc(location):''}</p><p>${esc(description)}</p>${club.coachingServices?`<h2>Services</h2><p>${esc(Array.isArray(club.coachingServices)?club.coachingServices.join(', '):club.coachingServices)}</p>`:''}<p><a href="/directory/${enc(club.slug)}">View this ${esc(label.toLowerCase())} on RallyHub</a></p>`
    });
    continue;
  }
  const clubDescription=`${club.name} pickleball club in County ${club.county}. Find ${club.venues?.length||0} venue${club.venues?.length===1?'':'s'}${club.sessions?.length?`, ${club.sessions.length} weekly session${club.sessions.length===1?'':'s'}`:''}, maps, playing times and contact information on RallyHub.`;
  const clubSchema={
    '@context':'https://schema.org','@type':'SportsOrganization',name:club.name,url:`${site}/directory/${club.slug}`,sport:'Pickleball',description:club.description||clubDescription,
    areaServed:{'@type':'AdministrativeArea',name:`County ${club.county}`},
    location:(club.venues||[]).map(v=>({'@type':'SportsActivityLocation',name:v.name,address:{'@type':'PostalAddress',streetAddress:v.address||'',addressRegion:club.county,postalCode:v.eircode||''},...(Number.isFinite(v.latitude)&&Number.isFinite(v.longitude)?{geo:{'@type':'GeoCoordinates',latitude:v.latitude,longitude:v.longitude}}:{})}))
  };
  inject(`/directory/${club.slug}`,{
    title:`${club.name} | Pickleball in ${club.county} | RallyHub`,description:clubDescription,schema:[clubSchema],
    body:`<nav><a href="/directory">Irish Pickleball Directory</a> / <a href="/pickleball-clubs/${countySlug(club.county)}">${esc(club.county)}</a></nav><h1>${esc(club.name)}</h1><p>${esc(club.description||clubDescription)}</p><h2>Pickleball venues</h2>${club.venues?.length?`<ul>${club.venues.map(v=>`<li><a href="${venuePath(club,v)}">${esc(v.name)}</a>${v.address?` — ${esc(v.address)}`:''}${v.eircode?` · ${esc(v.eircode)}`:''}</li>`).join('')}</ul>`:'<p>Venue details are being updated.</p>'}<h2>Weekly pickleball sessions</h2>${club.sessions?.length?`<ul>${club.sessions.map(s=>{const v=(club.venues||[]).find(x=>x.id===s.venueId);return `<li>${esc(s.day)} ${esc(s.start)}${s.end?`–${esc(s.end)}`:''} — ${esc(s.level||'Club session')}${v?` at <a href="${venuePath(club,v)}">${esc(v.shortName||v.name)}</a>`:''}</li>`}).join('')}</ul>`:'<p>No verified weekly session times are currently listed. Contact the club before travelling.</p>'}`
  });

  for(const venue of club.venues||[]){
    const sessions=(club.sessions||[]).filter(s=>String(s.venueId)===String(venue.id));
    const address=[venue.address,venue.eircode].filter(Boolean).join(', ');
    const description=`${venue.shortName||venue.name} is a pickleball venue used by ${club.name} in County ${club.county}.${sessions.length?` View ${sessions.length} listed weekly session${sessions.length===1?'':'s'}, times and club details.`:' View venue and club details.'}`;
    const schema={
      '@context':'https://schema.org','@type':'SportsActivityLocation',name:venue.name,url:`${site}${venuePath(club,venue)}`,description,sport:'Pickleball',
      address:{'@type':'PostalAddress',streetAddress:venue.address||'',addressRegion:club.county,postalCode:venue.eircode||''},
      ...(Number.isFinite(venue.latitude)&&Number.isFinite(venue.longitude)?{geo:{'@type':'GeoCoordinates',latitude:venue.latitude,longitude:venue.longitude}}:{})
    };
    inject(venuePath(club,venue),{
      title:`Pickleball at ${venue.shortName||venue.name}, ${club.county} | ${club.name} | RallyHub`,description,schema:[schema],
      body:`<nav><a href="/directory">Directory</a> / <a href="/pickleball-clubs/${countySlug(club.county)}">${esc(club.county)}</a> / <a href="/directory/${encodeURIComponent(club.slug)}">${esc(club.name)}</a></nav><h1>${esc(venue.name)}</h1><p>${esc(description)}</p><p><strong>Address:</strong> ${esc(address||`County ${club.county}`)}</p>${venue.courts?`<p><strong>Courts:</strong> ${esc(venue.courts)}</p>`:''}<h2>Weekly sessions</h2>${sessions.length?`<ul>${sessions.map(s=>`<li>${esc(s.day)} ${esc(s.start)}${s.end?`–${esc(s.end)}`:''} — ${esc(s.level||'Club session')}</li>`).join('')}</ul>`:`<p>No verified weekly session times are currently listed. Contact ${esc(club.name)} before travelling.</p>`}`
    });
  }
}

inject('/events',{
  title:'Pickleball Events, Tournaments & Coaching in Ireland | RallyHub',
  description:'Discover upcoming pickleball events, tournaments, competitions, social events and coaching opportunities in Ireland as RallyHub Events develops.',
  schema:[{'@context':'https://schema.org','@type':'CollectionPage',name:'RallyHub Pickleball Events Ireland',url:`${site}/events`,description:'Irish pickleball events, tournaments, competitions, social events and coaching opportunities.'}],
  body:'<h1>Pickleball events and tournaments in Ireland</h1><p>RallyHub Events is being developed as a national place to discover pickleball tournaments, social events, competitions, coaching and other playing opportunities around Ireland.</p><p><a href="/directory">Find pickleball clubs and venues in Ireland</a></p>'
});

// Pages used in directory invitations must have correct metadata in the *HTTP HTML*.
// Crawlers for WhatsApp and email previews do not execute React effects.
const publicSupportPages = [
  ['/directory/help', 'RallyHub Directory Club Guide & Help', 'Claim and manage your free pickleball club listing on RallyHub.', 'How to claim your RallyHub directory listing', 'See how to claim a listing, manage club information and share places and times to play.'],
  ['/directory/quick-start', 'RallyHub Directory Quick Start Guide', 'A simple guide to claiming and managing your directory listing.', 'RallyHub Directory Quick Start', 'Claim your directory listing and update club details.'],
  ['/directory/story', 'RallyHub Directory Explained', 'How RallyHub connects clubs with more players.', 'Get discovered on RallyHub', 'Put your club on the map and help players find you.'],
  ['/directory/add', 'Add Your Pickleball Club | RallyHub', 'Add or update a pickleball listing across Ireland.', 'Add a pickleball club or venue', 'Share your club, venue or playing sessions on RallyHub.'],
  ['/about', 'About RallyHub | Irish Pickleball Community', 'The RallyHub story and its mission to connect players, clubs and events.', 'About RallyHub', 'Learn about the people and ideas behind RallyHub.'],
  ['/contact', 'Contact RallyHub | Questions and Support', 'Contact RallyHub about clubs, directory listings, events or feedback.', 'Contact RallyHub', 'Get in touch with the RallyHub team.'],
];
for (const [route,title,description,heading,body] of publicSupportPages) {
  inject(route,{
    title,description,
    schema:[{'@context':'https://schema.org','@type':'WebPage',name:title,url:`${site}${route}`,description}],
    body:`<nav><a href="/directory">Directory</a></nav><h1>${esc(heading)}</h1><p>${esc(body)}</p><p><a href="${esc(route)}">Open ${esc(heading)} on RallyHub</a></p>`,
  });
}

const socialShare=rallyhubShareForPath('/social-tournival');
inject('/social-tournival',{
  title:socialShare.title,description:socialShare.description,robots:'noindex,follow',
  body:'<h1>Social Tournival</h1><p>Play · Connect · Belong</p><p>Sign in using the RallyHub email approved for hosting.</p><a href="/login?returnTo=%2Fsocial-tournival">Sign in to host</a>'
});

console.log(`Pre-rendered SEO HTML for ${publicClubs.length} clubs and ${directoryClubs.length-publicClubs.length} other providers, ${counties.length} counties and ${publicClubs.reduce((n,c)=>n+(c.venues?.length||0),0)} venues.`);
