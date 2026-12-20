(function (root, factory) {
    const node = typeof module === 'object' && module.exports;
    const api = factory(node ? require('./trip-date-utils') : root.TripDateUtils, node ? require('./trip-links') : root.TripLinks, node ? require('./departure-colors') : root.DepartureColors, node ? require('./inline-format') : root.TripText);
    if (node) module.exports = api;
    else root.TripDiscovery = api;
    if (!node && root.document) root.document.addEventListener('DOMContentLoaded', () => api.initCatalog(root.document));
}(typeof globalThis !== 'undefined' ? globalThis : this, function (dates, links, colors, textFormat) {
    'use strict';
    const experiences = Object.freeze({ trek: 'Treks', beach: 'Beaches', heritage: 'Heritage', getaway: 'Relaxed getaways', adventure: 'Adventure', other: 'Other experiences' });
    const escape = dates.escapeHTML;
    function experiencesFor(trip) {
        const values = Array.isArray(trip.experiences) ? trip.experiences : [trip.experience];
        const selected = [...new Set(values.filter(value => typeof value === 'string' && Object.prototype.hasOwnProperty.call(experiences, value)))];
        return selected.length ? selected : ['other'];
    }
    function experience(trip) { return experiencesFor(trip)[0]; }
    function category(trip) {
        const badge = String(trip.badge || '').toLowerCase();
        if (badge.includes('trek')) return 'trek';
        if (badge.includes('road')) return 'roadtrip';
        if (badge.includes('expedition')) return 'expedition';
        if (badge.includes('backpack') || badge.includes('hill')) return 'backpacking';
        if (badge.includes('adventure')) return 'trek';
        return badge.includes('backwater') ? 'backpacking' : 'other';
    }
    function safeImage(value) {
        if (typeof value !== 'string' || /[\s"'()<>\\\u0000-\u001f]/.test(value)) return false;
        if (/^https:\/\/[^/]+\//i.test(value)) {
            try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; }
            catch (_) { return false; }
        }
        return /^images\/[A-Za-z0-9_./-]+$/.test(value) && !value.split('/').some(part => part === '..' || part === '.');
    }
    function imagePath(trip) { return safeImage(trip.cardImage) ? trip.cardImage : safeImage(trip.image) ? trip.image : 'images/logo.jpg'; }
    function departureOptions(trips, referenceDate) {
        const ranges = new Map();
        trips.forEach(trip => dates.getUpcomingDateRanges(trip, referenceDate).forEach(range => { if (!ranges.has(range.key)) ranges.set(range.key, range); }));
        return [...ranges.values()].sort((a, b) => a.start - b.start || a.end - b.end);
    }
    const durationLabels = {'2d-1n': '2 Days / 1 Night', '3d-2n': '3 Days / 2 Nights'};
    const durationKey = value => {
        const match = String(value || '').match(/^\s*(\d+)\s*(?:days?|d)\s*(?:[/,–-]|and)?\s*(\d+)\s*(?:nights?|n)\s*$/i);
        return match ? `${match[1]}d-${match[2]}n` : '';
    };
    function filterTrips(trips, state, referenceDate) {
        const terms = String(state.query || '').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
        return trips.filter(trip => {
            if (state.duration && durationKey(trip.duration) !== state.duration) return false;
            if (state.collection === 'long' && !(Number.parseInt(String(trip.duration || ''), 10) >= 3)) return false;
            if (!state.showComingSoon && (trip.isActive === false || !dates.getUpcomingDateRanges(trip, referenceDate).length)) return false;
            const window = dates.dateWindow(state.when, referenceDate);
            if(window && !dates.getUpcomingDateRanges(trip, referenceDate).some(range=>range.start.getTime()>=window.start&&range.start.getTime()<window.end))return false;
            if (state.category && state.category !== 'all' && category(trip) !== state.category) return false;
            if (state.experience && state.experience !== 'all' && !experiencesFor(trip).includes(state.experience)) return false;
            if (state.departure && !dates.getUpcomingDateRanges(trip, referenceDate).some(range => range.key === state.departure)) return false;
            const searchable = ['title', 'cardTitle', 'location', 'cardSummary', 'departureCity', 'badge'].map(field => String(trip[field] || '')).concat(experiencesFor(trip).map(key => experiences[key]), trip.isBestseller === true ? 'Bestseller' : '').join(' ').toLocaleLowerCase();
            return terms.every(term => searchable.includes(term));
        });
    }
    function pricedDeparture(ranges, departure, when) {
        return ranges.find(range => range.key === departure) || (when ? ranges[0] : undefined);
    }
    function sortTrips(trips, referenceDate, order = 'next', when = '', recommended = [], departure = '') {
        if (order === 'manager') {
            const positions = new Map(recommended.map((id, index) => [id, index]));
            return [...trips].sort((a, b) => (positions.get(a.id) ?? recommended.length) - (positions.get(b.id) ?? recommended.length));
        }
        const window = dates.dateWindow(when, referenceDate);
        const keyed = trips.map((trip, index) => ({ trip, index, ranges: dates.getUpcomingDateRanges(trip, referenceDate).filter(range =>
            !window || (range.start.getTime() >= window.start && range.start.getTime() < window.end)) }));
        const rank = item => item.trip.isActive === false ? 2 : item.ranges.length ? 0 : 1;
        const price = item => {const range=pricedDeparture(item.ranges,departure,when)||item.ranges[0];const fare=range&&dates.departurePricing(item.trip,range.originalLabel);if(fare)return fare.price;const value=String(item.trip.price??'').replace(/[₹,\s]/g,'');return /^\d+(?:\.\d+)?$/.test(value)&&Number(value)>0?Number(value):null;};
        const compare = (a,b) => {
            if(order==='title')return displayTitle(a.trip).localeCompare(displayTitle(b.trip),'en',{sensitivity:'base'});
            if(order==='price-asc'||order==='price-desc'){const x=price(a),y=price(b);return x===null?(y===null?0:1):y===null?-1:(order==='price-desc'?-1:1)*(x-y);}
            return a.ranges[0]&&b.ranges[0]?a.ranges[0].start-b.ranges[0].start:0;
        };
        return keyed.sort((a, b) => rank(a) - rank(b) || compare(a,b) || Number(b.trip.featured === true) - Number(a.trip.featured === true) || a.index - b.index).map(item => item.trip);
    }
    function displayTitle(trip) {
        let value = (textFormat ? textFormat.plain(trip.cardTitle || trip.title || '') : String(trip.cardTitle || trip.title || '')).replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu,'').trim();
        const letters = value.replace(/[^A-Za-z]/g,'');
        if (letters && letters === letters.toUpperCase()) value = value.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
        return value;
    }
    function formattedTitle(trip){const raw=String(trip.cardTitle||trip.title||'');return textFormat&&raw.includes('*')?textFormat.html(raw):escape(displayTitle(trip));}
    function renderDeparture(trip, range) {
        const title=displayTitle(trip),href=links.departureUrl(trip.id,range.originalLabel);
        return '<a class="departure-bar" data-batch-color="'+(colors?colors.key(trip.batchColor,trip.id):'forest')+'" href="'+escape(href)+'" aria-label="'+escape(title+' — '+range.fullLabel)+'"><time class="departure-date" datetime="'+escape(range.startKey)+'">'+escape(range.shortLabel)+'</time><span class="departure-name">'+formattedTitle(trip)+'</span><span class="departure-arrow" aria-hidden="true">→</span></a>';
    }
    function renderPrice(trip) {
        const amount = value => {
            const text = String(value ?? '').replace(/[₹,]/g, '').trim();
            return /^\d+(?:\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
        };
        const selling = amount(trip.price), original = amount(trip.originalPrice);
        const discounted = Number.isFinite(original) && selling > 0 && original > selling;
        const money = value => '₹' + value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
        if (!trip.price) return '<span class="trip-price-unit">Ask us for pricing</span>';
        return (discounted ? '<del class="trip-original-price" aria-label="Original price '+escape(money(original))+'">'+escape(money(original))+'</del>' : '') +
            '<span class="trip-price"'+(discounted ? ' aria-label="Discounted price '+escape(money(selling))+'"' : '')+'>'+escape(trip.price)+'</span><span class="trip-price-unit">per person</span>'+(discounted?'<span class="trip-savings">Save '+escape(money(original-selling))+'</span>':'');
    }
    function renderCard(trip, referenceDate, state) {
        state = state || {};
        const title = displayTitle(trip), window=dates.dateWindow(state.when,referenceDate);
        const ranges = dates.getUpcomingDateRanges(trip, referenceDate).filter(range=>!window||(range.start.getTime()>=window.start&&range.start.getTime()<window.end));
        const scopedTrip=window?{...trip,availableDates:ranges.map(range=>range.originalLabel)}:trip;
        const teaser=String(trip.cardSummary || (Array.isArray(trip.highlights)?trip.highlights[0]||'':''));
        const selected = pricedDeparture(ranges, state.departure, state.when);
        const fare = selected && dates.departurePricing(trip, selected.originalLabel);
        const fareText = selected ? [selected.shortLabel, fare?.note].filter(Boolean).join(' · ') : '';
        const href = selected && typeof links.departureUrl === 'function' ? links.departureUrl(trip.id, selected.originalLabel) : links.detailUrl(trip.id);
        const covers = typeof ResponsiveImages !== 'undefined' && ResponsiveImages.deviceSources
            ? ResponsiveImages.deviceSources(trip, {...state.photo, placement: 'card'}) : '';
        const fallback = safeImage(trip.image) && trip.image !== imagePath(trip) ? trip.image : 'images/logo.jpg';
        const selectedExperiences = experiencesFor(trip);
        const labels = selectedExperiences.map(key => key === 'other' ? String(trip.badge || 'Trip') : experiences[key]);
        const dateOptions = {showRemaining: false, hideAvailableStatus: state.compact && state.enhanced, departureLink: date => links.departureUrl?.(trip.id, date.originalLabel)};
        const photo = typeof ResponsiveImages !== 'undefined'
            ? ResponsiveImages.attributes(imagePath(trip), trip.cardFocalPoint, state.photo)
            : 'src="' + escape(imagePath(trip)) + '"';
        const priority = state.photo?.eager ? 'loading="eager" fetchpriority="high"'
            : state.photo?.deferred ? 'loading="eager" fetchpriority="low"' : 'loading="lazy"';
        return `<article class="trip-card discovery-card ${trip.isActive === false ? 'trip-inactive' : ''}" data-trip-id="${escape(trip.id)}" data-category="${category(trip)}">
            <div class="trip-image">${covers ? `<picture>${covers}` : ''}<img ${photo} data-image-fallback="${escape(fallback)}" alt="${escape(title)}" ${priority} decoding="async">${covers ? '</picture>' : ''}<div class="trip-card-types">${labels.map((label, index) => `<span class="trip-badge" data-experience="${escape(selectedExperiences[index])}">${escape(label)}</span>`).join('')}</div>${trip.isBestseller === true ? '<span class="trip-bestseller-badge">Bestseller</span>' : ''}${trip.isActive === false ? '<span class="trip-inactive-badge">Coming Soon</span>' : ''}</div>
            <div class="trip-content"><h3><a class="trip-card-title" href="${escape(href)}">${formattedTitle(trip)}</a></h3>
            ${!state.compact && trip.location ? `<p class="trip-location"><i class="fas fa-map-marker-alt" aria-hidden="true"></i> ${escape(trip.location)}</p>` : ''}
            ${(!state.compact || state.enhanced) && teaser.trim() ? `<p class="trip-card-summary">${escape((textFormat?textFormat.plain(teaser):teaser).trim().slice(0, 160))}</p>` : ''}
            ${state.enhanced ? dates.renderTripDateTags(scopedTrip,referenceDate,3,dateOptions) : state.compact ? (ranges[0] ? `<p class="trip-next-departure">Next departure: <time datetime="${escape(ranges[0].startKey)}" title="${escape(ranges[0].fullLabel)}">${escape(ranges[0].shortLabel)}</time></p>` : `<p class="trip-next-departure">${escape(dates.unavailableDateLabel(trip, referenceDate))}</p>`) : dates.renderTripDateTags(selected ? { ...scopedTrip, availableDates: [selected.originalLabel] } : scopedTrip, referenceDate, 3, dateOptions)}
            <div class="trip-meta">${trip.duration ? `<span><i class="fas fa-clock" aria-hidden="true"></i> ${escape(trip.duration)}</span>` : ''}${trip.difficulty ? `<span><i class="fas fa-signal" aria-hidden="true"></i> ${escape(trip.difficulty)}</span>` : ''}${trip.isActive !== false && typeof document !== 'undefined' && document.getElementById?.('tripsDynamicGrid') ? '<button type="button" class="save-choice" data-save-trip="'+escape(trip.id)+'" aria-pressed="false">Save</button>' : ''}</div>
            ${trip.departureCity && String(trip.departureCity).trim() ? `<p class="trip-departure-city">Departs from ${escape(String(trip.departureCity).trim().slice(0, 80))}</p>` : ''}

            <div class="trip-footer"><div class="trip-footer-top"><div${state.hidePrice ? ' hidden' : ''}>${renderPrice({...trip, price: dates.displayPrice(trip, (selected || ranges[0])?.originalLabel, referenceDate)})}${fareText ? '<small> · ' + escape(fareText) + '</small>' : ''}</div><button type="button" class="planner-enquiry trip-card-help" data-enquiry-trip="${escape(trip.id)}" data-enquiry-date="${escape(selected?.originalLabel||'')}" aria-label="${escape('Request a callback about '+title)}">Help me choose</button></div><a href="${escape(href)}" class="btn btn-small trip-card-details" aria-label="${escape((trip.isActive === false ? 'View details for ' : 'View dates and details for ') + title)}">${trip.isActive === false ? 'View Details' : 'View trip'}</a></div></div></article>`;
    }
    function attachImageFallbacks(container) {
        if (!container || typeof container.querySelectorAll !== 'function') return;
        container.querySelectorAll('img[data-image-fallback]').forEach(image => {
            const queue = [...new Set([image.dataset.imageFallback, 'images/logo.jpg'])]
                .filter(path => safeImage(path) && path !== (image.getAttribute('src') || image.dataset.deferredSrc));
            // Consume the marker now so repeated enhancement cannot attach a
            // second handler. A failed final logo terminates the finite queue.
            delete image.dataset.imageFallback;
            const cleanup = () => { image.removeEventListener('error', recover); image.removeEventListener('load', cleanup); };
            const recover = () => {
                const sources = image.parentElement?.querySelectorAll('source[data-device-cover]');
                if (sources?.length) { sources.forEach(node => node.remove()); return; }
                const fallback = queue.shift(); if (fallback) { image.removeAttribute('srcset'); image.src = fallback; } else cleanup(); };
            image.addEventListener('error', recover);
            image.addEventListener('load', cleanup);
            if (!image.dataset.deferredSrc && image.complete) { if (image.naturalWidth) cleanup(); else recover(); }
        });
    }
    function mountControls(container, trips, options, referenceDate, onChange) {
        if (!container || typeof container.replaceChildren !== 'function') return null;
        const document = container.ownerDocument, state = { query: '', experience: 'all', departure: '', category: 'all', showComingSoon: false };
        container.hidden = !options.enabled; container.replaceChildren();
        const make = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };
        const control = (title, node) => { const label = make('label'); label.className = 'discovery-field' + (node.type === 'search' ? ' discovery-search' : ''); node.setAttribute('aria-label', title); label.append(make('span', title), node); container.append(label); };
        const inputs = [];
        const update = reset => { for (const [node, field] of inputs) state[field] = node.value; onChange({ ...state }, reset === true); };
        if (options.showSearch) {
            const input = make('input'); input.type = 'search'; input.placeholder = 'Search trips or places'; input.maxLength = 200; input.addEventListener('input', update); inputs.push([input, 'query']); control('Find your trip', input);
        }
        if (options.showExperienceFilter) {
            const select = make('select'), all = make('option', 'All experiences'); all.value = 'all'; select.append(all);
            const available = new Set(trips.flatMap(experiencesFor));
            Object.entries(experiences).filter(([key]) => available.has(key)).forEach(([key, title]) => { const option = make('option', title); option.value = key; select.append(option); });
            select.addEventListener('change', update); inputs.push([select, 'experience']); control('Choose your experience', select);
        }
        if (options.showWeekendFilter) {
            const select = make('select'), all = make('option', 'All upcoming dates'); all.value = ''; select.append(all);
            departureOptions(trips, referenceDate).forEach(range => { const option = make('option', range.fullLabel); option.value = range.key; select.append(option); });
            select.addEventListener('change', update); inputs.push([select, 'departure']); control('Choose your departure', select);
        }
        const reset = make('button', 'Reset filters'); reset.type = 'button'; reset.className = 'discovery-reset';
        const resetValues = () => { inputs.forEach(([node, field]) => { node.value = field === 'experience' ? 'all' : ''; }); update(true); };
        reset.addEventListener('click', resetValues); container.append(reset);
        return { reset: resetValues, state: () => ({ ...state }), restore: saved => {
            for (const [node, field] of inputs) {
                const value = String(saved[field] || (field === 'experience' ? 'all' : ''));
                node.value = node.tagName === 'SELECT' && ![...node.options].some(option => option.value === value) ? (field === 'experience' ? 'all' : '') : value.slice(0, 200);
                state[field] = node.value;
            }
            return { ...state };
        } };
    }

    function organiseCatalogControls(container) {
        if (!container) return null;
        const document = container.ownerDocument;
        const reset = container.querySelector('.discovery-reset');
        const fields = [...container.querySelectorAll('.discovery-field:not(.discovery-search)')];
        const actions = document.createElement('div'); actions.className = 'catalogue-search-actions';
        container.classList.toggle('catalogue-controls-only', !container.querySelector('.discovery-search'));
        let toggle, caption, resultsButton, placeTypes=()=>{};
        if (fields.length) {
            const panel = document.createElement('div'); panel.id = container.id + '-panel'; panel.className = 'catalogue-filter-panel'; panel.hidden = true;
            toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'catalogue-filter-toggle';
            toggle.setAttribute('aria-controls', panel.id); toggle.setAttribute('aria-expanded', 'false');
            caption = document.createElement('span'); caption.textContent = 'Filters';
            const arrow = document.createElement('span'); arrow.textContent = '▾'; arrow.setAttribute('aria-hidden', 'true');
            toggle.append(caption, arrow);
            const setOpen = open => { panel.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); arrow.textContent = open ? '▴' : '▾'; };
            toggle.addEventListener('click', () => setOpen(panel.hidden));
            panel.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); setOpen(false); toggle.focus(); } });
            fields.forEach(field => panel.append(field));
            const types=document.querySelector('.filter-buttons'),typeHint=document.querySelector('.filter-context');
            if(types && typeHint && !container.hidden){
                const anchor=document.createComment('Trip types position');typeHint.before(anchor);
                const group=document.createElement('div');group.className='catalogue-trip-types';anchor.after(group);group.append(typeHint,types);
                const mobile=document.defaultView.matchMedia('(max-width:767px)'),originalHint=typeHint.textContent;
                placeTypes=()=>{
                    typeHint.textContent=mobile.matches?'Trip type':originalHint;
                    if(mobile.matches){panel.prepend(group);if(reset)panel.insertBefore(reset,resultsButton);}
                    else{anchor.after(group);if(reset)actions.append(reset);}
                };
                mobile.addEventListener('change',placeTypes);
                if(reset)reset.addEventListener('click',()=>{if(mobile.matches){setOpen(false);toggle.focus();}});
            }
            const comingSoon = document.getElementById('show-coming-soon')?.closest('label');
            if (!container.hidden && comingSoon) panel.append(comingSoon);
            resultsButton = document.createElement('button'); resultsButton.type = 'button'; resultsButton.className = 'catalogue-show-results';
            resultsButton.addEventListener('click', () => {
                setOpen(false);
                const status = document.getElementById('trip-results-status');
                if (status) { status.tabIndex = -1; status.focus({ preventScroll: true }); status.scrollIntoView({ block: 'start' }); }
            });
            panel.append(resultsButton);
            actions.append(toggle); container.append(actions, panel);
        } else container.append(actions);
        if (reset) actions.append(reset);placeTypes();
        return { update: (state, resultCount) => {
            const count = Number(Boolean(state.category && state.category !== 'all')) + Number(Boolean(state.experience && state.experience !== 'all')) + Number(Boolean(state.departure)) + Number(Boolean(state.showComingSoon)) + Number(Boolean(state.when));
            if (caption) caption.textContent = count ? `Filters (${count})` : 'Filters';
            if (toggle) toggle.classList.toggle('has-filters', count > 0);
            if (reset) reset.disabled = !(state.query || count || (state.category && state.category !== 'all') || state.showComingSoon);
            if (resultsButton) resultsButton.textContent = resultCount ? `Show ${resultCount} ${resultCount === 1 ? 'trip' : 'trips'}` : 'See results · no matches';
        } };
    }
    async function initCatalog(document) {
        const grid = document.getElementById('tripsDynamicGrid');
        if (!grid || typeof tripsData !== 'object') return;
        const root = document.defaultView;
        const bengaluru = new URLSearchParams(root.location.search).get('weekend-trips') === '1';
        const trips = Object.entries(tripsData)
            .map(([id, trip]) => ({ ...trip, id, departureCity: String(trip.departureCity || '').trim() || 'Bengaluru' }))
            .filter(trip => !bengaluru || /^(bengaluru|bangalore)$/i.test(String(trip.departureCity || '').trim()));
        const referenceDate = new Date();
        if (bengaluru) {
            document.title = 'Weekend trips from Bengaluru | Team Weekend Trekkers';
            for (const [selector, label] of [
                ['.page-header h1', 'Weekend trips from Bengaluru'],
                ['.page-header p', 'Browse available departures, dates and prices.'],
            ]) {
                const node = document.querySelector(selector);
                node.setAttribute('data-fixed-copy', '');
                node.hidden = false;
                node.textContent = label;
            }
            const shortcuts = document.getElementById('weekendTripLinks');
            shortcuts.hidden = false;
            const url = new URL(root.location.href);
            for (const link of shortcuts.querySelectorAll('a')) {
                const filter = new URL(link.href).searchParams;
                if (['when', 'collection'].every(key => url.searchParams.get(key) === filter.get(key))) {
                    link.setAttribute('aria-current', 'page');
                }
            }
            document.getElementById('show-coming-soon').closest('label').hidden = true;
        }
        const config = root.HomepageSettings ? await root.HomepageSettings.load(root.fetch.bind(root)) : { discovery: { enabled: true, showSearch: true, showExperienceFilter: true, showWeekendFilter: true } };
        const all = root.HomepageSettings ? root.HomepageSettings.visibleTrips(trips, config, referenceDate) : trips;
        if (config.discovery.hideComingSoonTrips) document.getElementById('show-coming-soon')?.closest('label')?.remove();
        if (config.discovery.showTripTypeFilter === false) {
            document.querySelector('.filter-context')?.remove();
            document.querySelector('.filter-buttons')?.remove();
        }
        let current = { query: '', experience: 'all', departure: '', category: 'all', showComingSoon: false };
        let catalogControls;
        const sortSelect=document.getElementById('catalogueSort'),sortLabels={manager:'manager order',next:'next departure first',title:'name A–Z','price-asc':'price low to high','price-desc':'price high to low'};
        const readOrder=()=>Object.hasOwn(sortLabels,new URLSearchParams(root.location.search).get('sort'))?new URLSearchParams(root.location.search).get('sort'):'next';
        let order=readOrder();if(sortSelect)sortSelect.value=order;
        const readFilters = () => {
            const params = new URLSearchParams(root.location.search);
            const category = params.get('type') || 'all';
            const duration = params.get('duration');
            return {duration:Object.hasOwn(durationLabels,duration)?duration:'',query:(params.get('q') || '').slice(0,200), experience:params.get('experience') || 'all',
                departure:params.get('departure') || '', category:[...document.querySelectorAll('[data-filter]')].some(button=>button.dataset.filter===category)?category:'all',
                showComingSoon:!bengaluru&&!config.discovery.hideComingSoonTrips&&params.get('unavailable')==='1',collection:params.get('collection')==='long'?'long':'',when:dates.dateWindow(params.get('when'),referenceDate)?params.get('when'):''};
        };
        const writeFilters = () => {
            if (!root.location.href || !root.history?.replaceState) return;
            const url = new URL(root.location.href);
            for (const [key,value] of Object.entries({q:current.query,experience:current.experience==='all'?'':current.experience,
                duration:current.duration,departure:current.departure,collection:current.collection||'',when:current.when||'',type:current.category==='all'?'':current.category,unavailable:current.showComingSoon?'1':'',sort:order==='next'?'':order})) {
                if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
            }
            if(url.href!==root.location.href)root.history.replaceState(root.history.state,'',url.href);
        };
        const status = document.getElementById('trip-results-status'), comingSoon = document.getElementById('show-coming-soon');
        if (status) status.tabIndex = -1;
        const selectedFilters = document.createElement('div'); selectedFilters.className = 'catalogue-selected-filters'; selectedFilters.setAttribute('aria-label', 'Your trip filters'); selectedFilters.setAttribute('role', 'group');
        if (status) status.after(selectedFilters);
        selectedFilters.hidden = true;
        let selectionSignature = '', lastMarkup;
        const updateSelectedFilters = () => {
            const entries = [];
            if (current.query.trim()) entries.push(['query', `Search: ${current.query.trim()}`]);
            if (current.duration) entries.push(['duration', durationLabels[current.duration]]);
            if (current.collection === 'long') entries.push(['collection', 'Three days or more']);
            if (current.experience !== 'all') entries.push(['experience', experiences[current.experience] || 'Experience']);
            if (current.when) entries.push(['when',dates.dateWindow(current.when,referenceDate)?.label||'Selected weekend']);
            if (current.departure) entries.push(['departure', departureOptions(all, referenceDate).find(range => range.key === current.departure)?.fullLabel || 'Selected departure']);
            if (current.category !== 'all') entries.push(['category', [...document.querySelectorAll('[data-filter]')].find(button => button.dataset.filter === current.category)?.textContent.trim() || 'Trip type']);
            if (current.showComingSoon) entries.push(['showComingSoon', 'Includes trips without dates']);
            const signature = JSON.stringify(entries);
            if (signature === selectionSignature) return;
            selectionSignature = signature; selectedFilters.replaceChildren(); selectedFilters.hidden = !entries.length;
            entries.forEach(([field, label]) => {
                const button = document.createElement('button'); button.type = 'button'; button.dataset.removeFilter = field; button.className = 'catalogue-filter-chip';
                button.textContent = label + ' ×'; button.setAttribute('aria-label', 'Remove filter: ' + label);
                button.addEventListener('click', () => {
                    current[field] = field === 'showComingSoon' ? false : ['experience', 'category'].includes(field) ? 'all' : '';
                    controls?.restore(current);
                    if (comingSoon) comingSoon.checked = current.showComingSoon;
                    document.querySelectorAll('[data-filter]').forEach(node => { node.classList.toggle('active', node.dataset.filter === current.category); node.setAttribute('aria-pressed', String(node.dataset.filter === current.category)); });
                    render();
                    (selectedFilters.querySelector('button') || document.querySelector('#trip-discovery-controls input[type="search"]') || status)?.focus({ preventScroll: true });
                });
                selectedFilters.append(button);
            });
            if (entries.length > 1 && controls) {
                const clear = document.createElement('button');
                clear.type = 'button';
                clear.className = 'catalogue-filter-chip clear-all';
                clear.textContent = 'Clear all filters';
                clear.onclick = () => {
                    controls.reset();
                    status?.focus({ preventScroll: true });
                };
                selectedFilters.append(clear);
            }
        };
        const typeButtons = [...document.querySelectorAll('.filter-buttons [data-filter]')];
        let emptySearchTimer;
        const durationButtons = [...document.querySelectorAll('[data-trip-duration]')];
        const render = () => {
            durationButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tripDuration === (current.duration || ''))));
            const matching = filterTrips(all, { ...current, category: 'all' }, referenceDate);
            const matchingTypes = new Set(matching.map(category));
            typeButtons.forEach(button => {
                const type = button.dataset.filter;
                button.hidden = type !== 'all' && !matchingTypes.has(type);
            });
            const visible = sortTrips(current.category === 'all' ? matching : matching.filter(trip => category(trip) === current.category), referenceDate, order, current.when,
                config.tripDisplayOrder?.[["week","weekend"].includes(current.when) ? "weekend" : "all"] || [], current.departure);
            root.clearTimeout(emptySearchTimer);
            if (!visible.length && (current.query || current.when || current.departure || current.experience !== 'all' || current.category !== 'all')) {
                emptySearchTimer = root.setTimeout(() => root.TwtJourney?.track('search_no_results'), 600);
            }
            const selectedDay = current.departure ? departureOptions(all, referenceDate).find(range => range.key === current.departure)?.startKey : null;
            if (selectedDay) root.TwtJourney?.track('departure_searched', null, selectedDay);
            const markup = visible.length ? visible.map(trip => renderCard(trip, referenceDate, current)).join('') : `<div class="discovery-empty"><h2>${current.when === 'week' ? 'No matching departures this week' : 'No matching trips'}</h2><p>Try another departure or experience, or reset the filters.</p><button type="button" class="discovery-reset" data-reset-results>Reset filters</button></div>`;
            if (markup !== lastMarkup) { grid.innerHTML = markup; lastMarkup = markup; attachImageFallbacks(grid); }
            const resultText = `${visible.length} ${visible.length === 1 ? 'trip' : 'trips'} found${current.showComingSoon ? ' · includes trips without available dates' : ''}`;
            if (status && status.textContent !== resultText) status.textContent = resultText;
            if (catalogControls) catalogControls.update(current, visible.length);
            updateSelectedFilters();
            writeFilters();
            root.dispatchEvent(new root.Event('tripdurationchange'));
            const reset = grid.querySelector('[data-reset-results]'); if (reset) reset.onclick = () => { current.category = 'all'; current.showComingSoon = false; current.when=''; current.duration=''; if (comingSoon) comingSoon.checked = false; document.querySelectorAll('[data-filter]').forEach(button => { button.classList.toggle('active', button.dataset.filter === 'all'); button.setAttribute('aria-pressed', String(button.dataset.filter === 'all')); }); controls ? controls.reset() : render(); };
        };
        const controls = mountControls(document.getElementById('trip-discovery-controls'), all, config.discovery, referenceDate, (state, reset) => {
            current = { ...state, category: reset ? 'all' : current.category, showComingSoon: reset ? false : current.showComingSoon, when:reset?'':current.when, collection:reset?'':current.collection, duration:reset?'':current.duration };
            if (reset) {
                if (comingSoon) comingSoon.checked = false;
                document.querySelectorAll('[data-filter]').forEach(button => { button.classList.toggle('active', button.dataset.filter === 'all'); button.setAttribute('aria-pressed', String(button.dataset.filter === 'all')); });
            }
            render();
        });
        durationButtons.forEach(button => button.addEventListener('click', () => {
            current.duration = button.dataset.tripDuration;
            render();
        }));
        if (comingSoon) comingSoon.addEventListener('change', () => { current.showComingSoon = comingSoon.checked; render(); });
        document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
            current.category = button.dataset.filter;
            document.querySelectorAll('[data-filter]').forEach(other => { other.classList.toggle('active', other === button); other.setAttribute('aria-pressed', String(other === button)); }); render();
        }));
        const container=document.getElementById('trip-discovery-controls');
        if(container){
            catalogControls = organiseCatalogControls(container);
            const restore = () => {
                order=readOrder();if(sortSelect)sortSelect.value=order;
                const saved = readFilters();
                const restored=controls?.restore(saved)||{query:'',experience:'all',departure:''};
                current = {...saved,query:restored.query,experience:restored.experience,departure:restored.departure};
                if(comingSoon)comingSoon.checked=current.showComingSoon;
                document.querySelectorAll('[data-filter]').forEach(button=>{button.classList.toggle('active',button.dataset.filter===current.category);button.setAttribute('aria-pressed',String(button.dataset.filter===current.category));});
            };
            restore();
            root.addEventListener('popstate',()=>{restore();render();});
        }
        render();
        if(sortSelect){sortSelect.addEventListener('change',()=>{order=Object.hasOwn(sortLabels,sortSelect.value)?sortSelect.value:'next';render();});sortSelect.disabled=false;}
        setInterval(()=>{referenceDate.setTime(Date.now());render();},30000);
    }
    return { renderPrice, renderDeparture, displayTitle, experiences, experiencesFor, experience, category, safeImage, imagePath, departureOptions, filterTrips, sortTrips, renderCard, attachImageFallbacks, mountControls, initCatalog };
}));
