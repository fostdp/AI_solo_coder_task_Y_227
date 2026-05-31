class CelestialBody {
    constructor(name, type, declination, rightAscension, description) {
        this.name = name;
        this.type = type;
        this.declination = declination;
        this.rightAscension = rightAscension;
        this.description = description;
    }

    isPoleStar() {
        return this.declination > 85;
    }

    isSun() {
        return this.type === 'sun';
    }

    isVisible(weather) {
        return weather.visibility >= 0.6;
    }
}

class MeasurementError {
    constructor(config = {}) {
        this.instrumentBase = config.instrumentBase || 0.5;
        this.humanBase = config.humanBase || 1.0;
        this.weatherMultiplier = config.weatherMultiplier || 1.0;
        this.seeded = config.seed || null;
    }

    generate(weather) {
        const mult = this._weatherMultiplier(weather);
        const instrument = this._gaussian(0, this.instrumentBase * mult);
        const human = this._gaussian(0, this.humanBase * mult);
        return parseFloat((instrument + human).toFixed(2));
    }

    _weatherMultiplier(weather) {
        const map = { '晴朗': 1.0, '多云': 2.5, '阴天': Infinity };
        return map[weather] || 1.0;
    }

    _gaussian(mean, stdDev) {
        let u1, u2;
        do { u1 = Math.random(); } while (u1 === 0);
        u2 = Math.random();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        return mean + z * stdDev;
    }

    static forWeather(weather) {
        const configs = {
            '晴朗': { instrumentBase: 0.3, humanBase: 0.7, weatherMultiplier: 1.0 },
            '多云': { instrumentBase: 0.5, humanBase: 1.2, weatherMultiplier: 2.0 },
            '阴天': null
        };
        return configs[weather] ? new MeasurementError(configs[weather]) : null;
    }
}

class WeatherCondition {
    static CONDITIONS = {
        '晴朗': { visibility: 1.0, cloudCover: 0.0, description: '万里无云', starOpacity: 1.0, bodyOpacity: 1.0 },
        '多云': { visibility: 0.6, cloudCover: 0.5, description: '薄云遮天', starOpacity: 0.3, bodyOpacity: 0.5 },
        '阴天': { visibility: 0.0, cloudCover: 1.0, description: '乌云密布', starOpacity: 0.0, bodyOpacity: 0.0 }
    };

    constructor(name) {
        this.name = name;
        const props = WeatherCondition.CONDITIONS[name];
        if (!props) throw new Error(`未知天气: ${name}`);
        this.visibility = props.visibility;
        this.cloudCover = props.cloudCover;
        this.description = props.description;
        this.starOpacity = props.starOpacity;
        this.bodyOpacity = props.bodyOpacity;
    }

    canObserve() {
        return this.visibility >= 0.6;
    }

    static randomTransition() {
        const weights = [['晴朗', 3], ['多云', 2], ['阴天', 1]];
        const total = weights.reduce((s, w) => s + w[1], 0);
        let r = Math.random() * total;
        for (const [name, weight] of weights) {
            r -= weight;
            if (r <= 0) return name;
        }
        return '晴朗';
    }
}

class LatitudeCalculator {
    static calculate(altitude, declination, error, celestialBody) {
        let latitude;
        if (celestialBody.isPoleStar()) {
            latitude = altitude + error;
        } else {
            const altWithErr = altitude + error;
            const sinLat = Math.sin(altWithErr * Math.PI / 180) / Math.sin(declination * Math.PI / 180);
            const clampedSinLat = Math.max(-1, Math.min(1, sinLat));
            latitude = Math.asin(clampedSinLat) * 180 / Math.PI;
        }
        return Math.max(-90, Math.min(90, latitude));
    }
}

class NavigationObservation {
    constructor({ celestialBody, altitude, weather, timestamp }) {
        this.celestialBody = celestialBody;
        this.altitude = altitude;
        this.weather = new WeatherCondition(weather);
        this.timestamp = timestamp || new Date().toISOString();
        this.error = null;
        this.calculatedLatitude = null;
        this.blocked = false;
        this.blockReason = null;
    }

    execute() {
        if (!this.weather.canObserve()) {
            this.blocked = true;
            this.blockReason = `${this.weather.description}，无法观测天体`;
            return this;
        }

        const errorModel = MeasurementError.forWeather(this.weather.name);
        if (!errorModel) {
            this.blocked = true;
            this.blockReason = '天气条件不允许观测';
            return this;
        }

        this.error = errorModel.generate(this.weather.name);
        this.calculatedLatitude = LatitudeCalculator.calculate(
            this.altitude,
            this.celestialBody.declination,
            this.error,
            this.celestialBody
        );
        return this;
    }

    toResponse() {
        const base = {
            celestialBody: this.celestialBody.name,
            declination: this.celestialBody.declination,
            measuredAltitude: this.altitude,
            weather: this.weather.name,
            timestamp: this.timestamp
        };

        if (this.blocked) {
            return { ...base, calculatedLatitude: null, measurementError: null, blocked: true, blockReason: this.blockReason };
        }

        return {
            ...base,
            calculatedLatitude: this.calculatedLatitude,
            measurementError: this.error,
            blocked: false,
            blockReason: null
        };
    }
}

class TrajectoryWaypoint {
    constructor({ observation, shipName, targetLatitude, longitude, heading, notes }) {
        this.celestialBody = observation.celestialBody.name;
        this.measuredAltitude = observation.altitude;
        this.calculatedLatitude = observation.calculatedLatitude;
        this.measurementError = observation.error;
        this.weather = observation.weather.name;
        this.shipName = shipName;
        this.deviation = observation.calculatedLatitude !== null ? observation.calculatedLatitude - targetLatitude : null;
        this.longitude = longitude;
        this.heading = heading;
        this.notes = notes || '';
        this.timestamp = observation.timestamp;
    }

    toStorage() {
        return {
            celestial_body: this.celestialBody,
            measured_altitude: this.measuredAltitude,
            calculated_latitude: this.calculatedLatitude,
            measurement_error: this.measurementError,
            weather: this.weather,
            ship_name: this.shipName,
            deviation: this.deviation,
            longitude: this.longitude,
            heading: this.heading,
            notes: this.notes
        };
    }

    static fromRow(row) {
        return {
            id: row.id,
            timestamp: row.timestamp,
            celestial_body: row.celestial_body,
            measured_altitude: row.measured_altitude,
            calculated_latitude: row.calculated_latitude,
            actual_latitude: row.actual_latitude,
            deviation: row.deviation,
            ship_name: row.ship_name,
            weather: row.weather,
            measurement_error: row.measurement_error,
            longitude: row.longitude,
            heading: row.heading,
            notes: row.notes
        };
    }
}

class AncientNavigation {
    constructor() {
        this.celestialBodies = new Map();
        this._initCelestialBodies();
    }

    _initCelestialBodies() {
        const bodies = [
            new CelestialBody('北极星', 'star', 89.2641, 2.5302, '北极星是最靠近北天极的恒星，古代航海重要导航星'),
            new CelestialBody('太阳', 'sun', 23.44, 0, '太阳，白昼导航的主要天体'),
            new CelestialBody('织女星', 'star', 38.7837, 18.6156, '天琴座α星，夏季大三角之一'),
            new CelestialBody('天狼星', 'star', -16.7161, 6.7525, '大犬座α星，夜空中最亮的恒星')
        ];
        bodies.forEach(b => this.celestialBodies.set(b.name, b));
    }

    getCelestialBody(name) {
        return this.celestialBodies.get(name) || null;
    }

    getAllCelestialBodies() {
        return Array.from(this.celestialBodies.values());
    }

    observe({ celestialBodyName, altitude, weather }) {
        const body = this.getCelestialBody(celestialBodyName);
        if (!body) {
            return { blocked: true, blockReason: `未知天体: ${celestialBodyName}`, calculatedLatitude: null, measurementError: null };
        }
        if (typeof altitude !== 'number' || altitude < 0 || altitude > 90) {
            return { blocked: true, blockReason: '高度角必须在0°-90°之间', calculatedLatitude: null, measurementError: null };
        }

        const observation = new NavigationObservation({ celestialBody: body, altitude, weather });
        observation.execute();
        return observation.toResponse();
    }

    createWaypoint(observationResult, { shipName, targetLatitude, longitude, heading, notes }) {
        if (observationResult.blocked) return null;

        const body = this.getCelestialBody(observationResult.celestialBody);
        const observation = new NavigationObservation({ celestialBody: body, altitude: observationResult.measuredAltitude, weather: observationResult.weather });
        observation.error = observationResult.measurementError;
        observation.calculatedLatitude = observationResult.calculatedLatitude;

        return new TrajectoryWaypoint({ observation, shipName, targetLatitude, longitude, heading, notes });
    }
}

module.exports = {
    CelestialBody,
    MeasurementError,
    WeatherCondition,
    LatitudeCalculator,
    NavigationObservation,
    TrajectoryWaypoint,
    AncientNavigation
};
