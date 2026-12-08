import type { FunctionDecl } from '../providers/gemini.ts';

// Tool declarations Wayla (Gemini) can call. Implementations live in tools.ts.
export const DECLS: FunctionDecl[] = [
  { name: 'search_places', description: 'Find real places in Qatar on Google Maps (restaurants, beaches, parks, museums, malls...). Returns name, place_id, rating, review count, location, price, open now.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'e.g. "Malabar biryani", "family beach", "indoor kids play"' }, near_lat: { type: 'number' }, near_lng: { type: 'number' }, radius_km: { type: 'number' }, open_now: { type: 'boolean' }, indoor_only: { type: 'boolean' }, min_rating: { type: 'number' } }, required: ['query'] } },
  { name: 'get_weather', description: 'Hourly weather forecast at a place and time (temperature, feels-like, wind, rain chance).',
    parameters: { type: 'object', properties: { lat: { type: 'number' }, lng: { type: 'number' }, time_iso: { type: 'string', description: 'ISO time, default now' }, place_name: { type: 'string' } }, required: ['lat', 'lng'] } },
  { name: 'get_route', description: 'Live traffic-aware drive time (or metro/walk) between two points, with a route map.',
    parameters: { type: 'object', properties: { from_lat: { type: 'number' }, from_lng: { type: 'number' }, from_name: { type: 'string' }, to_lat: { type: 'number' }, to_lng: { type: 'number' }, to_name: { type: 'string' }, depart_iso: { type: 'string' }, mode: { type: 'string', enum: ['car', 'metro', 'walk'] } }, required: ['to_lat', 'to_lng', 'to_name'] } },
  { name: 'list_events', description: 'Verified events in Qatar from our calendar (fireworks, concerts, festivals) with time, price, tickets, metro and parking info.',
    parameters: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' }, days: { type: 'number', description: 'how many days from date, default 1' }, query: { type: 'string' }, category: { type: 'string' } } } },
  { name: 'search_offers', description: 'Verified deals and offers in Qatar (brunch, family, shopping, attractions) that are live now.',
    parameters: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string', enum: ['food', 'brunch', 'shopping', 'attraction', 'family', 'travel', 'other'] } } } },
  { name: 'web_search', description: 'Live web search (news, opening dates, new places, visa/baggage rules, event details, prices on official sites). Use when our own tools have no data or the info may be recent. Returns titles, links and snippets; cite only these.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'Search words, include "Qatar" or "Doha" when relevant' }, recent: { type: 'string', enum: ['day', 'week', 'month'], description: 'only recent pages' }, news: { type: 'boolean' } }, required: ['query'] } },
  { name: 'search_flights', description: 'Recent cheapest fares from Doha (or another city) to a destination for a month. Prices may change; booking is on the partner site.',
    parameters: { type: 'object', properties: { from: { type: 'string', description: 'city or IATA, default DOH' }, to: { type: 'string', description: 'city or IATA e.g. Kochi, COK' }, month: { type: 'string', description: 'YYYY-MM' }, direct_only: { type: 'boolean' } }, required: ['to', 'month'] } },
  { name: 'create_fare_alert', description: 'Notify the user when a fare drops under a price. Only call after the user agrees.',
    parameters: { type: 'object', properties: { to: { type: 'string' }, month: { type: 'string' }, max_price_qar: { type: 'number' } }, required: ['to', 'month', 'max_price_qar'] } },
  { name: 'make_plan', description: 'Build and VERIFY a timed plan from places found with search_places (and events from list_events). The user approves it in the app afterwards.',
    parameters: { type: 'object', properties: {
      start_lat: { type: 'number', description: 'Only if the user starts somewhere else than their live location' }, start_lng: { type: 'number' }, start_name: { type: 'string' },
      title: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' }, start_time: { type: 'string', description: 'HH:mm Doha time' },
      party_size: { type: 'number' }, budget_qar_pp: { type: 'number' }, transport: { type: 'string', enum: ['car', 'metro', 'taxi', 'walk', 'mixed'] },
      stops: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, google_place_id: { type: 'string' }, event_id: { type: 'string' }, lat: { type: 'number' }, lng: { type: 'number' }, category: { type: 'string' }, visit_minutes: { type: 'number' }, fixed_start_time: { type: 'string', description: 'HH:mm for events' }, est_cost_qar_pp: { type: 'number' } }, required: ['name', 'visit_minutes'] } },
    }, required: ['title', 'date', 'start_time', 'stops'] } },
];

