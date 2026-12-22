(function (root, factory) {
    const api = factory();

    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }

    root.TripDateUtils = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const MONTHS = {
        jan: 0,
        january: 0,
        feb: 1,
        february: 1,
        mar: 2,
        march: 2,
        apr: 3,
        april: 3,
        may: 4,
        jun: 5,
        june: 5,
        jul: 6,
        july: 6,
        aug: 7,
        august: 7,
        sep: 8,
        sept: 8,
        september: 8,
        oct: 9,
        october: 9,
        nov: 10,
        november: 10,
        dec: 11,
        december: 11
    };

    const MONTH_LABELS = [
        'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
        'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];

    function getMonthIndex(value) {
        if (!value) return null;
        const month = MONTHS[String(value).toLowerCase()];
        return Number.isInteger(month) ? month : null;
    }

    function createDate(year, month, day) {
        const date = new Date(Date.UTC(year, month, day));
        if (
            date.getUTCFullYear() !== year ||
            date.getUTCMonth() !== month ||
            date.getUTCDate() !== day
        ) {
            return null;
        }
        return date;
    }

    function toDateKey(date) {
        return [
            date.getUTCFullYear(),
            String(date.getUTCMonth() + 1).padStart(2, '0'),
            String(date.getUTCDate()).padStart(2, '0')
        ].join('-');
    }

    function formatDateRange(start, end, uppercase) {
        const startMonth = MONTH_LABELS[start.getUTCMonth()];
        const endMonth = MONTH_LABELS[end.getUTCMonth()];
        const startMonthLabel = uppercase ? startMonth.toUpperCase() : startMonth;
        const endMonthLabel = uppercase ? endMonth.toUpperCase() : endMonth;
        const startDay = start.getUTCDate();
        const endDay = end.getUTCDate();
        const startYear = start.getUTCFullYear();
        const endYear = end.getUTCFullYear();

        if (startYear === endYear && start.getUTCMonth() === end.getUTCMonth()) {
            if (startDay === endDay) {
                return uppercase
                    ? `${startMonthLabel} ${startDay}, ${startYear}`
                    : `${startMonthLabel} ${startDay}`;
            }
            return uppercase
                ? `${startMonthLabel} ${startDay}–${endDay}, ${startYear}`
                : `${startMonthLabel} ${startDay}–${endDay}`;
        }

        if (startYear === endYear) {
            return uppercase
                ? `${startMonthLabel} ${startDay}–${endMonthLabel} ${endDay}, ${startYear}`
                : `${startMonthLabel} ${startDay}–${endMonthLabel} ${endDay}`;
        }

        return uppercase
            ? `${startMonthLabel} ${startDay}, ${startYear}–${endMonthLabel} ${endDay}, ${endYear}`
            : `${startMonthLabel} ${startDay}–${endMonthLabel} ${endDay}`;
    }

    function normalizeDateLabel(value) {
        return String(value || '')
            .trim()
            .replace(/[–—]/g, '-')
            .replace(/\.(?=\s*\d{4}(?:-\d{2,4})?\s*$)/, ', ')
            .replace(/\s+/g, ' ');
    }

    // Reuse parsing across cards, filters and calendars. Availability still
    // checks the current time on every call. Never share mutable Date objects.
    const parsedRanges = new Map();
    const weekdayFormat = new Intl.DateTimeFormat('en-US', {weekday:'long', timeZone:'UTC'});
    const indiaFormat = new Intl.DateTimeFormat('en-US', {
        timeZone:'Asia/Kolkata', year:'numeric', month:'numeric', day:'numeric'
    });
    function parseTripDateRange(value) {
        if (typeof value !== 'string' || value.length > 128) return parseRange(value);
        if (!parsedRanges.has(value)) {
            if (parsedRanges.size >= 512) parsedRanges.delete(parsedRanges.keys().next().value);
            parsedRanges.set(value, parseRange(value));
        }
        const range = parsedRanges.get(value);
        return range && {...range, start:new Date(range.start), end:new Date(range.end)};
    }

    function parseRange(value) {
        const label = normalizeDateLabel(value);
        if (!label) return null;

        let startMonth;
        let endMonth;
        let startDay;
        let endDay;
        let startYear;
        let endYear;
        let match;

        match = label.match(/^([A-Za-z]+)\s+(\d{1,2})\s*-\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})(?:-(\d{2,4}))?$/);
        if (match) {
            startMonth = getMonthIndex(match[1]);
            endMonth = getMonthIndex(match[3]);
            startDay = Number(match[2]);
            endDay = Number(match[4]);
            startYear = Number(match[5]);

            if (match[6]) {
                const suppliedEndYear = Number(match[6]);
                endYear = match[6].length === 2
                    ? Math.floor(startYear / 100) * 100 + suppliedEndYear
                    : suppliedEndYear;
            } else {
                endYear = endMonth < startMonth ? startYear + 1 : startYear;
            }
        } else {
            match = label.match(/^([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2}),\s*(\d{4})$/);
            if (match) {
                startMonth = getMonthIndex(match[1]);
                endMonth = startMonth;
                startDay = Number(match[2]);
                endDay = Number(match[3]);
                startYear = Number(match[4]);
                endYear = startYear;
            } else {
                match = label.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
                if (!match) return null;

                startMonth = getMonthIndex(match[1]);
                endMonth = startMonth;
                startDay = Number(match[2]);
                endDay = startDay;
                startYear = Number(match[3]);
                endYear = startYear;
            }
        }

        if (startMonth === null || endMonth === null) return null;

        const start = createDate(startYear, startMonth, startDay);
        const end = createDate(endYear, endMonth, endDay);
        if (!start || !end || end.getTime() < start.getTime()) return null;

        const weekday = weekdayFormat.format(start);

        return {
            originalLabel: value,
            start,
            end,
            startKey: toDateKey(start),
            endKey: toDateKey(end),
            key: `${toDateKey(start)}/${toDateKey(end)}`,
            shortLabel: formatDateRange(start, end, false),
            fullLabel: formatDateRange(start, end, true),
            weekdayLabel: `${weekday} Departures`
        };
    }

    function getIndiaTodayTimestamp(referenceDate) {
        const reference = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())
            ? referenceDate
            : new Date();
        const parts = indiaFormat.formatToParts(reference);
        const values = {};

        parts.forEach(part => {
            if (part.type !== 'literal') values[part.type] = Number(part.value);
        });

        return Date.UTC(values.year, values.month - 1, values.day);
    }

    function departureMinutes(trip) {
        const explicit = /^(\d{2}):(\d{2})$/.exec(trip && trip.departureTime || '');
        if (explicit && Number(explicit[1]) < 24 && Number(explicit[2]) < 60) return Number(explicit[1]) * 60 + Number(explicit[2]);
        const pickup = trip && Array.isArray(trip.boardingLocations) ? trip.boardingLocations.find(point => /^\d{1,2}:\d{2}\s*[AP]M$/i.test(String(point.time || '').trim())) : null;
        const clock = pickup && /^(\d{1,2}):(\d{2})\s*([AP]M)$/i.exec(pickup.time.trim());
        if (clock && Number(clock[1]) >= 1 && Number(clock[1]) <= 12 && Number(clock[2]) < 60) return (Number(clock[1]) % 12 + (clock[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(clock[2]);
        return 22 * 60;
    }
    function bookingCutoff(trip, range) {
        // Label start is the departure day. IST is UTC+05:30; bookings close 24 hours afterwards.
        return new Date(range.start.getTime() + (departureMinutes(trip) - 330) * 60000 + 86400000);
    }
    function seatsLeft(trip,key) {
        if (!trip?.seatCounts || !key) return undefined;
        const counts=JSON.parse(trip.seatCounts);
        if(!Object.hasOwn(counts,key))return undefined;
        const value=counts[key];
        if(!Number.isInteger(value)||value<0||value>9999)throw Error('Invalid seat count');
        return value;
    }
    function getUpcomingDateRanges(trip, referenceDate) {
        const closed=new Set([...(Array.isArray(trip?.closedDepartures)?trip.closedDepartures:[]),...(Array.isArray(trip?.soldOutDepartures)?trip.soldOutDepartures:[])]);
        if (!trip || trip.isActive === false || !Array.isArray(trip.availableDates)) {
            return [];
        }

        const now = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime()) ? referenceDate.getTime() : Date.now();
        const seen = new Set();

        return trip.availableDates
            .map(parseTripDateRange)
            .filter(dateRange => {
                if (!dateRange || seatsLeft(trip,dateRange.key)===0 || closed.has(dateRange.key) || bookingCutoff(trip, dateRange).getTime() <= now || seen.has(dateRange.key)) {
                    return false;
                }
                seen.add(dateRange.key);
                return true;
            })
            .sort((left, right) => left.start.getTime() - right.start.getTime());
    }

    function unavailableDateLabel(trip, referenceDate) {
        if (trip?.isActive === false) return 'Coming soon';
        const future = getUpcomingDateRanges({ ...trip, closedDepartures: [], soldOutDepartures: [],seatCounts:null }, referenceDate);
        if(future.length && future.every(range=>seatsLeft(trip,range.key)===0||(trip.soldOutDepartures||[]).includes(range.key)))return 'Sold out for current dates';
        return future.length ? 'Booking closed for current dates' : 'New dates coming soon';
    }

    function departureStatus(trip,key){
        const left=seatsLeft(trip,key);
        if(left===0||(trip.soldOutDepartures||[]).includes(key))return {key:'sold-out',label:'Sold out'};
        if((trip.closedDepartures||[]).includes(key))return {key:'closed',label:'Bookings closed'};
        if(left!==undefined)return {key:'available',label:((trip.confirmedDepartures||[]).includes(key)?'Confirmed · ':'')+left+(left===1?' seat left':' seats left')};
        if((trip.confirmedDepartures||[]).includes(key))return {key:'confirmed',label:'Confirmed departure'};
        return {key:'available',label:'Accepting bookings'};
    }

    function dateWindow(value,referenceDate){
        const today=getIndiaTodayTimestamp(referenceDate),day=86400000,now=new Date(today);
        if(value==='week'){
            const monday=today-((now.getUTCDay()+6)%7)*day;
            return {start:monday,end:monday+7*day,label:'This week'};
        }
        if(value==='weekend'||value==='next-weekend'){
            const weekday=now.getUTCDay(),friday=today+((weekday===0?-2:weekday===6?-1:5-weekday)+(value==='next-weekend'?7:0))*day;
            return {start:friday,end:friday+3*day,label:value==='weekend'?'This weekend':'Next weekend'};
        }
        const month=/^month:(\d{4})-(\d{2})$/.exec(value||'');
        if(month&&Number(month[2])>=1&&Number(month[2])<=12){const start=Date.UTC(Number(month[1]),Number(month[2])-1,1);return {start,end:Date.UTC(Number(month[1]),Number(month[2]),1),label:new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(start))};}
        return null;
    }

    function getTripDateTags(trip, referenceDate, limit) {
        const tagLimit = Number.isInteger(limit) && limit > 0 ? limit : 3;
        const dates = getUpcomingDateRanges(trip, referenceDate);

        return {
            visible: dates.slice(0, tagLimit),
            remaining: Math.max(0, dates.length - tagLimit)
        };
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        }[character]));
    }

    function renderTripDateTags(trip, referenceDate, limit, {showRemaining = true, departureLink, hideAvailableStatus = false} = {}) {
        const tags = getTripDateTags(trip, referenceDate, limit);

        if (tags.visible.length === 0) {
            return `
                <div class="trip-dates trip-dates-empty" aria-label="Available trip dates">
                    <span class="trip-dates-label"><i class="far fa-calendar-alt" aria-hidden="true"></i> ${escapeHTML(unavailableDateLabel(trip, referenceDate))}</span>
                </div>`;
        }

        const dateTags = tags.visible.map(date => {
            const status = departureStatus(trip, date.key);
            const href = status.key !== 'sold-out' && departureLink?.(date);
            const tag = href ? 'a' : 'span';
            return `
            <${tag} class="trip-date-tag"${href ? ` href="${escapeHTML(href)}"` : ''} title="${escapeHTML(date.fullLabel)}">
                <time datetime="${date.startKey}">${escapeHTML(date.shortLabel)}</time>
                ${departurePricing(trip, date.originalLabel) ? `<span class="departure-date-price">${escapeHTML(formatPrice(departurePricing(trip, date.originalLabel).price))} / person</span>` : trip.price ? `<span class="departure-date-price">${escapeHTML(String(trip.price))} / person</span>` : ''}
                ${hideAvailableStatus && status.key === 'available' && seatsLeft(trip,date.key)===undefined ? '' : `<span class="departure-status" data-status="${status.key}">${status.label}</span>`}
            </${tag}>`;
        }).join('');
        const remaining = showRemaining && tags.remaining > 0
            ? `<span class="trip-date-more" aria-label="${tags.remaining} more dates">+${tags.remaining} more</span>`
            : '';

        return `
            <div class="trip-dates" aria-label="Available trip dates">
                <span class="trip-dates-label"><i class="far fa-calendar-alt" aria-hidden="true"></i> Available dates</span>
                <div class="trip-date-tags">${dateTags}${remaining}</div>
            </div>`;
    }

    function buildUpcomingBatches(trips, referenceDate, limit) {
        const batchLimit = Number.isInteger(limit) && limit > 0 ? limit : 3;
        const batches = new Map();

        (Array.isArray(trips) ? trips : []).forEach(trip => {
            if (!trip || trip.isActive === false) return;

            getUpcomingDateRanges(trip, referenceDate).forEach(dateRange => {
                if (!batches.has(dateRange.key)) {
                    batches.set(dateRange.key, {
                        key: dateRange.key,
                        start: dateRange.start,
                        end: dateRange.end,
                        datetime: dateRange.startKey,
                        dateLabel: dateRange.fullLabel,
                        weekdayLabel: dateRange.weekdayLabel,
                        trips: []
                    });
                }

                const batch = batches.get(dateRange.key);
                const tripKey = trip.id || trip.title;
                if (!batch.trips.some(batchTrip => (batchTrip.id || batchTrip.title) === tripKey)) {
                    batch.trips.push({
                        id: trip.id,
                        title: trip.title,
                        price: displayPrice(trip, dateRange.originalLabel),
                        location: trip.location
                    });
                }
            });
        });

        return Array.from(batches.values())
            .sort((left, right) => left.start.getTime() - right.start.getTime())
            .slice(0, batchLimit);
    }

    function pickupPoints(trip, fallback = []) {
        const configured = Array.isArray(trip.boardingLocations) ? trip.boardingLocations : [];
        return (configured.some(point => point?.name && point.time) ? configured : fallback)
            .filter(point => typeof point?.name === "string" && point.name.trim());
    }

    // A chosen departure always wins, including when it has the regular fare.
    function displayPrice(trip, label, referenceDate) {
        const date = label || getUpcomingDateRanges(trip, referenceDate)[0]?.originalLabel;
        const fare = date && departurePricing(trip, date);
        return fare ? formatPrice(fare.price) : trip.price;
    }

    function departurePricing(trip, date) {
        const key = parseTripDateRange(date)?.key;
        const entry = key && trip.departurePricing?.[key];
        if (!Number.isSafeInteger(entry?.price) || entry.price <= 0) return null;
        return {price: entry.price, note: String(entry.note || '').trim().slice(0, 120) || 'Special departure pricing'};
    }

    const formatPrice = amount => '\u20b9' + amount.toLocaleString('en-IN');

    return {
        displayPrice, departurePricing,
        pickupPoints,
        formatPrice,
        departureStatus, seatsLeft,
        dateWindow,
        unavailableDateLabel,
        departureMinutes,
        bookingCutoff,
        parseTripDateRange,
        getUpcomingDateRanges,
        getTripDateTags,
        buildUpcomingBatches,
        renderTripDateTags,
        escapeHTML
    };
}));
