class NavigationModel {
    constructor() {
        this.selectedCelestial = '北极星';
        this.selectedDeclination = 89.2641;
        this.altitude = 45;
        this.calculatedLatitude = null;
        this.measurementError = null;
        this.targetLatitude = 35;
        this.actualLatitude = 30 + Math.random() * 20;
        this.shipLongitude = 120;
    }

    selectCelestial(name, declination) {
        this.selectedCelestial = name;
        this.selectedDeclination = declination;
        this.calculatedLatitude = null;
        this.measurementError = null;
    }

    setAltitude(value) {
        this.altitude = value;
    }

    async measure(weather) {
        if (!weather.canObserve()) {
            return { blocked: true, blockReason: `${weather.description}，无法观测天体` };
        }

        try {
            const response = await fetch('/api/navigate/observe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    celestialBodyName: this.selectedCelestial,
                    altitude: this.altitude,
                    weather: weather.name
                })
            });

            const data = await response.json();

            if (data.blocked) return data;

            this.calculatedLatitude = data.calculatedLatitude;
            this.measurementError = data.measurementError;
            return data;
        } catch (error) {
            return { blocked: true, blockReason: `计算错误: ${error.message}` };
        }
    }

    getDeviation() {
        if (this.calculatedLatitude === null) return null;
        return this.calculatedLatitude - this.targetLatitude;
    }

    getDeviationDisplay() {
        const dev = this.getDeviation();
        if (dev === null) return '--';
        const dir = dev >= 0 ? '北' : '南';
        return `${Math.abs(dev).toFixed(2)}° ${dir}偏`;
    }

    getLatitudeDisplay() {
        if (this.calculatedLatitude === null) return '--';
        const dir = this.calculatedLatitude >= 0 ? 'N' : 'S';
        return `${Math.abs(this.calculatedLatitude).toFixed(2)}°${dir}`;
    }

    advanceLongitude() {
        this.shipLongitude += (Math.random() - 0.3) * 2;
    }

    getHeading() {
        const dev = this.getDeviation();
        return dev !== null ? (dev > 0 ? '南' : '北') : null;
    }

    reset() {
        this.calculatedLatitude = null;
        this.measurementError = null;
    }
}

class WeatherSystem {
    constructor() {
        this.current = '晴朗';
        this.clouds = this._generateClouds(8);
        this.timer = 0;
        this.duration = 600 + Math.floor(Math.random() * 400);
        this.manualOverride = false;

        this.PROPERTIES = {
            '晴朗': { icon: '☀️', color: '#ffd700', visibility: 1.0, cloudCover: 0, description: '万里无云', starOpacity: 1, bodyOpacity: 1 },
            '多云': { icon: '⛅', color: '#a0a0a0', visibility: 0.6, cloudCover: 0.5, description: '薄云遮天', starOpacity: 0.3, bodyOpacity: 0.5 },
            '阴天': { icon: '☁️', color: '#666', visibility: 0.0, cloudCover: 1.0, description: '乌云密布', starOpacity: 0, bodyOpacity: 0 }
        };
    }

    _generateClouds(count) {
        const clouds = [];
        for (let i = 0; i < count; i++) {
            clouds.push({
                x: Math.random() * 900,
                y: 30 + Math.random() * 330,
                width: 80 + Math.random() * 120,
                height: 25 + Math.random() * 30,
                speed: 0.2 + Math.random() * 0.3,
                opacity: 0.4 + Math.random() * 0.4
            });
        }
        return clouds;
    }

    get props() {
        return this.PROPERTIES[this.current];
    }

    canObserve() {
        return this.props.visibility >= 0.6;
    }

    setWeather(name) {
        if (this.PROPERTIES[name]) {
            this.current = name;
            this.timer = 0;
            this.duration = 999999;
            this.manualOverride = true;
        }
    }

    update() {
        if (this.manualOverride) return;
        this.timer++;
        if (this.timer >= this.duration) {
            this.timer = 0;
            this.duration = 600 + Math.floor(Math.random() * 400);
            const weights = [['晴朗', 3], ['多云', 2], ['阴天', 1]];
            const total = weights.reduce((s, w) => s + w[1], 0);
            let r = Math.random() * total;
            for (const [name, weight] of weights) {
                r -= weight;
                if (r <= 0) { this.current = name; break; }
            }
            document.querySelectorAll('.weather-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.weather === this.current);
            });
        }
    }

    updateClouds(canvasWidth) {
        for (const cloud of this.clouds) {
            cloud.x += cloud.speed;
            if (cloud.x > canvasWidth + cloud.width) cloud.x = -cloud.width;
        }
    }

    syncButtons() {
        document.querySelectorAll('.weather-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.weather === this.current);
        });
    }

    updateIndicator() {
        const el = document.getElementById('weatherIndicator');
        el.textContent = `${this.props.icon} ${this.current}`;
        el.style.color = this.props.color;
    }
}

class TrajectoryStore {
    constructor() {
        this.waypoints = [];
    }

    add(lat, lon, timestamp) {
        this.waypoints.push({ latitude: lat, longitude: lon, timestamp: timestamp || new Date().toISOString() });
    }

    async save(apiData) {
        try {
            const response = await fetch('/api/navigate/log', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(apiData)
            });
            return await response.json();
        } catch (error) {
            console.error('保存日志失败:', error);
            return null;
        }
    }

    async load(limit = 10) {
        try {
            const response = await fetch(`/api/navigation-logs?limit=${limit}`);
            return await response.json();
        } catch (error) {
            console.error('加载日志失败:', error);
            return [];
        }
    }

    async exportCSV() {
        try {
            const response = await fetch('/api/route-track');
            const data = await response.json();
            if (!data.waypoints || data.waypoints.length === 0) return false;

            const header = '序号,时间,船名,天体,天气,高度角,测量误差,计算纬度,经度,偏移量,航向,备注\n';
            const rows = data.waypoints.map((w, i) =>
                `${i + 1},${w.timestamp},${w.ship_name},${w.celestial_body},${w.weather || ''},${w.measured_altitude},${w.measurement_error || ''},${w.calculated_latitude},${w.longitude || ''},${w.deviation},${w.heading || ''},${w.notes || ''}`
            ).join('\n');

            const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `航迹_${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            return true;
        } catch (error) {
            console.error('导出失败:', error);
            return false;
        }
    }

    hasWaypoints() {
        return this.waypoints.length > 1;
    }

    clear() {
        this.waypoints = [];
    }
}

class StarFieldRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        this.stars = [];
        this.constellations = [];
        this.meteors = [];
        this.milkyWayPoints = [];
        this._initStars(300);
        this._initConstellations();
        this._initMilkyWay();
    }

    _initStars(count) {
        const w = this.canvas.width;
        const h = this.canvas.height;
        for (let i = 0; i < count; i++) {
            this.stars.push({
                x: Math.random() * w,
                y: Math.random() * h * 0.6,
                size: Math.random() * 2.5 + 0.3,
                brightness: 0.3 + Math.random() * 0.7,
                twinkleSpeed: Math.random() * 0.03 + 0.005,
                twinklePhase: Math.random() * Math.PI * 2,
                color: this._starColor()
            });
        }
    }

    _starColor() {
        const r = Math.random();
        if (r < 0.6) return '#ffffff';
        if (r < 0.75) return '#aaccff';
        if (r < 0.85) return '#ffddaa';
        if (r < 0.93) return '#ffaaaa';
        return '#aaffcc';
    }

    _initConstellations() {
        const w = this.canvas.width;
        const h = this.canvas.height;
        const scale = w / 900;

        const defs = [
            { name: '北斗七星', stars: [
                { x: 120, y: 80 }, { x: 150, y: 70 }, { x: 185, y: 75 }, { x: 210, y: 95 },
                { x: 240, y: 110 }, { x: 270, y: 105 }, { x: 290, y: 130 }
            ], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6]] },
            { name: '仙后座', stars: [
                { x: 550, y: 60 }, { x: 580, y: 90 }, { x: 610, y: 65 }, { x: 640, y: 95 }, { x: 670, y: 70 }
            ], lines: [[0,1],[1,2],[2,3],[3,4]] },
            { name: '天琴座', stars: [
                { x: 700, y: 180 }, { x: 720, y: 210 }, { x: 740, y: 210 }, { x: 720, y: 240 }, { x: 740, y: 240 }
            ], lines: [[0,1],[0,2],[1,3],[2,4],[3,4]] },
            { name: '猎户座', stars: [
                { x: 400, y: 250 }, { x: 450, y: 250 }, { x: 425, y: 280 }, { x: 410, y: 310 }, { x: 440, y: 310 },
                { x: 380, y: 340 }, { x: 470, y: 340 }
            ], lines: [[0,2],[1,2],[2,3],[2,4],[3,5],[4,6]] }
        ];

        this.constellations = defs.map(d => ({
            name: d.name,
            stars: d.stars.map(s => ({ x: s.x * scale, y: s.y * scale })),
            lines: d.lines
        }));
    }

    _initMilkyWay() {
        const w = this.canvas.width;
        const h = this.canvas.height * 0.6;
        for (let i = 0; i < 400; i++) {
            const t = Math.random();
            const centerX = t * w;
            const centerY = h * 0.3 + Math.sin(t * Math.PI) * h * 0.15;
            const spread = 20 + Math.random() * 40;
            this.milkyWayPoints.push({
                x: centerX + (Math.random() - 0.5) * spread * 3,
                y: centerY + (Math.random() - 0.5) * spread,
                size: Math.random() * 1.2 + 0.2,
                brightness: 0.1 + Math.random() * 0.25
            });
        }
    }

    spawnMeteor() {
        if (this.meteors.length >= 3) return;
        if (Math.random() > 0.003) return;

        const w = this.canvas.width;
        const h = this.canvas.height;
        this.meteors.push({
            x: Math.random() * w * 0.8 + w * 0.1,
            y: Math.random() * h * 0.2,
            vx: 3 + Math.random() * 4,
            vy: 1.5 + Math.random() * 3,
            length: 40 + Math.random() * 60,
            life: 1,
            decay: 0.015 + Math.random() * 0.02
        });
    }

    drawSky(nav, weather) {
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        const isNight = nav.selectedCelestial !== '太阳';
        const wp = weather.props;

        if (isNight) {
            const g = ctx.createLinearGradient(0, 0, 0, h * 0.65);
            if (weather.current === '阴天') { g.addColorStop(0, '#0e0e18'); g.addColorStop(0.5, '#151520'); g.addColorStop(1, '#1a1a28'); }
            else if (weather.current === '多云') { g.addColorStop(0, '#0c0c22'); g.addColorStop(0.5, '#121238'); g.addColorStop(1, '#1a1a50'); }
            else { g.addColorStop(0, '#0a0a20'); g.addColorStop(0.5, '#151540'); g.addColorStop(1, '#202060'); }
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h * 0.65);

            if (wp.starOpacity > 0) {
                const time = Date.now() * 0.001;

                if (weather.current === '晴朗') {
                    ctx.fillStyle = `rgba(200, 210, 255, ${0.06 * wp.starOpacity})`;
                    this.milkyWayPoints.forEach(p => {
                        ctx.beginPath();
                        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                        ctx.fill();
                    });
                }

                this.stars.forEach(star => {
                    const twinkle = Math.sin(time * star.twinkleSpeed * 10 + star.twinklePhase) * 0.3 + 0.7;
                    ctx.fillStyle = star.color;
                    ctx.globalAlpha = star.brightness * twinkle * wp.starOpacity;
                    ctx.beginPath();
                    ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
                    ctx.fill();
                });
                ctx.globalAlpha = 1;

                if (weather.current === '晴朗') {
                    ctx.strokeStyle = `rgba(150, 180, 255, ${0.2 * wp.starOpacity})`;
                    ctx.lineWidth = 0.8;
                    this.constellations.forEach(c => {
                        c.lines.forEach(([a, b]) => {
                            ctx.beginPath();
                            ctx.moveTo(c.stars[a].x, c.stars[a].y);
                            ctx.lineTo(c.stars[b].x, c.stars[b].y);
                            ctx.stroke();
                        });

                        c.stars.forEach(s => {
                            ctx.fillStyle = `rgba(200, 220, 255, ${0.8 * wp.starOpacity})`;
                            ctx.beginPath();
                            ctx.arc(s.x, s.y, 2.5, 0, Math.PI * 2);
                            ctx.fill();
                        });

                        const midIdx = Math.floor(c.stars.length / 2);
                        const mid = c.stars[midIdx];
                        ctx.fillStyle = `rgba(180, 200, 255, ${0.4 * wp.starOpacity})`;
                        ctx.font = '10px Microsoft YaHei';
                        ctx.textAlign = 'center';
                        ctx.fillText(c.name, mid.x, mid.y - 10);
                    });
                }

                this.spawnMeteor();
                this.meteors = this.meteors.filter(m => m.life > 0);
                this.meteors.forEach(m => {
                    ctx.strokeStyle = `rgba(255, 255, 255, ${m.life * wp.starOpacity})`;
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.moveTo(m.x, m.y);
                    ctx.lineTo(m.x - m.vx * m.length * 0.15, m.y - m.vy * m.length * 0.15);
                    ctx.stroke();

                    const grad = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * m.length * 0.15, m.y - m.vy * m.length * 0.15);
                    grad.addColorStop(0, `rgba(255, 255, 255, ${m.life * wp.starOpacity})`);
                    grad.addColorStop(1, `rgba(255, 255, 255, 0)`);
                    ctx.strokeStyle = grad;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(m.x, m.y);
                    ctx.lineTo(m.x - m.vx * m.length * 0.3, m.y - m.vy * m.length * 0.3);
                    ctx.stroke();

                    m.x += m.vx;
                    m.y += m.vy;
                    m.life -= m.decay;
                });
            }
        } else {
            const g = ctx.createLinearGradient(0, 0, 0, h * 0.65);
            if (weather.current === '阴天') { g.addColorStop(0, '#707070'); g.addColorStop(0.5, '#808080'); g.addColorStop(1, '#909080'); }
            else if (weather.current === '多云') { g.addColorStop(0, '#7BA7BC'); g.addColorStop(0.5, '#9BBFCF'); g.addColorStop(1, '#C8D8C0'); }
            else { g.addColorStop(0, '#87CEEB'); g.addColorStop(0.5, '#B0E0E6'); g.addColorStop(1, '#F0E68C'); }
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h * 0.65);
        }
    }
}

class AstrolabeRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.cx = canvas.width / 2;
        this.cy = canvas.height / 2;
        this.radius = Math.min(this.cx, this.cy) - 10;
        this.rotationAngle = 0;
        this.targetRotation = 0;
        this.isDragging = false;
        this.dragStartAngle = 0;
        this.altitudeFromDrag = null;
    }

    getAltitudeFromEvent(e) {
        const rect = this.canvas.getBoundingClientRect();
        const mx = (e.clientX || e.touches[0].clientX) - rect.left;
        const my = (e.clientY || e.touches[0].clientY) - rect.top;
        const dx = mx - this.cx;
        const dy = my - this.cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 10 || dist > this.radius + 20) return null;

        const angle = Math.atan2(dy, dx);
        let altitude = 90 - (angle + Math.PI / 2) * 180 / Math.PI;
        while (altitude < 0) altitude += 360;
        if (altitude > 90 && altitude < 270) return null;
        if (altitude >= 270) altitude = 360 - altitude;
        altitude = Math.max(0, Math.min(90, altitude));
        return altitude;
    }

    onMouseDown(e) {
        const alt = this.getAltitudeFromEvent(e);
        if (alt !== null) {
            this.isDragging = true;
            this.altitudeFromDrag = alt;
            return true;
        }
        return false;
    }

    onMouseMove(e) {
        if (!this.isDragging) return false;
        const alt = this.getAltitudeFromEvent(e);
        if (alt !== null) {
            this.altitudeFromDrag = alt;
            return true;
        }
        return false;
    }

    onMouseUp() {
        const result = this.isDragging ? this.altitudeFromDrag : null;
        this.isDragging = false;
        this.altitudeFromDrag = null;
        return result;
    }

    draw(altitude, weather) {
        const ctx = this.ctx;
        const cx = this.cx;
        const cy = this.cy;
        const r = this.radius;
        const isNight = true;

        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        bgGrad.addColorStop(0, isNight ? '#2a2a4a' : '#3a3a5a');
        bgGrad.addColorStop(1, isNight ? '#1a1a2e' : '#2a2a3e');
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 215, 0, 0.4)';
        ctx.lineWidth = 1.5;
        for (let i = 1; i <= 4; i++) {
            ctx.beginPath();
            ctx.arc(cx, cy, r * (i / 5), 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(255, 215, 0, 0.3)';
        ctx.lineWidth = 1;
        for (let a = 0; a < 360; a += 15) {
            const rad = (a - 90) * Math.PI / 180;
            const inner = a % 45 === 0 ? r * 0.7 : r * 0.85;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
            ctx.lineTo(cx + Math.cos(rad) * r, cy + Math.sin(rad) * r);
            ctx.stroke();
        }

        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 10px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let a = 0; a <= 90; a += 15) {
            const rad = (a - 90) * Math.PI / 180;
            const labelR = r * 0.62;
            ctx.fillText(a + '°', cx + Math.cos(rad) * labelR, cy + Math.sin(rad) * labelR);
        }

        ctx.fillStyle = '#aaa';
        ctx.font = '9px Arial';
        const compassLabels = [
            { text: '北', angle: -90 }, { text: '东', angle: 0 },
            { text: '南', angle: 90 }, { text: '西', angle: 180 }
        ];
        compassLabels.forEach(cl => {
            const rad = cl.angle * Math.PI / 180;
            ctx.fillText(cl.text, cx + Math.cos(rad) * (r * 0.88), cy + Math.sin(rad) * (r * 0.88));
        });

        ctx.strokeStyle = 'rgba(255, 215, 0, 0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.4, cy);
        ctx.lineTo(cx + r * 0.4, cy);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(100, 200, 255, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const arcR = r * 0.5;
        ctx.arc(cx, cy, arcR, -Math.PI / 2, -Math.PI / 2 + (altitude / 90) * Math.PI, false);
        ctx.stroke();

        ctx.fillStyle = 'rgba(100, 200, 255, 0.15)';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, arcR, -Math.PI / 2, -Math.PI / 2 + (altitude / 90) * Math.PI, false);
        ctx.closePath();
        ctx.fill();

        const altRad = (altitude - 90) * Math.PI / 180;

        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(altRad) * (r * 0.8), cy + Math.sin(altRad) * (r * 0.8));
        ctx.stroke();

        ctx.fillStyle = '#ff6b6b';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(altRad) * (r * 0.8), cy + Math.sin(altRad) * (r * 0.8), 5, 0, Math.PI * 2);
        ctx.fill();

        const starX = cx + Math.cos(altRad) * (r * 0.55);
        const starY = cy + Math.sin(altRad) * (r * 0.55);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(starX, starY, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 200, 0.5)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
            const sa = (i / 4) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(starX + Math.cos(sa) * 4, starY + Math.sin(sa) * 4);
            ctx.lineTo(starX + Math.cos(sa) * 8, starY + Math.sin(sa) * 8);
            ctx.stroke();
        }

        ctx.fillStyle = '#888';
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#aaa';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#ffd700';
        ctx.font = '14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('⬆', cx, cy - r + 16);
    }
}

class RouteReplayModule {
    constructor() {
        this.points = [];
        this.isPlaying = false;
        this.currentPointIndex = 0;
        this.playSpeed = 1;
        this.historicalRoutes = [];
        this.selectedHistoricalRoute = null;
        this.comparisonResult = null;
    }

    async loadTimeline() {
        try {
            const response = await fetch('/api/navigation/replay?speed=1');
            const data = await response.json();
            this.points = data.points || [];
            return data;
        } catch (error) {
            console.error('加载时间线失败:', error);
            return { points: [], totalPoints: 0 };
        }
    }

    async loadHistoricalRoutes() {
        try {
            const response = await fetch('/api/ancient-routes');
            const data = await response.json();
            this.historicalRoutes = data;
            return data;
        } catch (error) {
            console.error('加载历史航线失败:', error);
            return [];
        }
    }

    async loadAnalysis() {
        try {
            const response = await fetch('/api/navigation/analysis');
            return await response.json();
        } catch (error) {
            console.error('加载导航分析失败:', error);
            return null;
        }
    }

    async compareWithHistorical(routeId) {
        try {
            const logsResponse = await fetch('/api/navigation-logs?limit=100');
            const logs = await logsResponse.json();
            const response = await fetch('/api/navigation/compare', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ logs, historicalRouteId: routeId })
            });
            this.comparisonResult = await response.json();
            return this.comparisonResult;
        } catch (error) {
            console.error('航线对比失败:', error);
            return null;
        }
    }

    play() {
        if (this.points.length === 0) return;
        this.isPlaying = true;
        this.currentPointIndex = 0;
    }

    pause() {
        this.isPlaying = false;
    }

    stop() {
        this.isPlaying = false;
        this.currentPointIndex = 0;
    }

    setSpeed(speed) {
        this.playSpeed = speed;
    }

    seekTo(progress) {
        this.currentPointIndex = Math.floor(progress * (this.points.length - 1));
    }

    getCurrentPoint() {
        if (this.points.length === 0) return null;
        const idx = Math.min(this.currentPointIndex, this.points.length - 1);
        return this.points[idx];
    }

    advance() {
        if (!this.isPlaying || this.points.length === 0) return false;
        const step = Math.max(1, Math.round(this.playSpeed));
        this.currentPointIndex += step;
        if (this.currentPointIndex >= this.points.length) {
            this.currentPointIndex = this.points.length - 1;
            this.isPlaying = false;
            return false;
        }
        return true;
    }

    getProgress() {
        if (this.points.length <= 1) return 0;
        return this.currentPointIndex / (this.points.length - 1);
    }

    drawReplayCanvas(canvas, historicalWaypoints) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        ctx.fillStyle = 'rgba(10, 20, 40, 0.95)';
        ctx.fillRect(0, 0, w, h);

        const mapBounds = this._calculateMapBounds(historicalWaypoints);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 0.5;
        for (let lat = -90; lat <= 90; lat += 30) {
            const y = this._latToY(lat, mapBounds, h);
            if (y > 0 && y < h) {
                ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
                ctx.fillStyle = 'rgba(255,255,255,0.3)';
                ctx.font = '9px Arial';
                ctx.textAlign = 'left';
                ctx.fillText(`${lat}°`, 2, y - 2);
            }
        }
        for (let lon = 0; lon <= 180; lon += 30) {
            const x = this._lonToX(lon, mapBounds, w);
            if (x > 0 && x < w) {
                ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
                ctx.fillStyle = 'rgba(255,255,255,0.3)';
                ctx.font = '9px Arial';
                ctx.textAlign = 'center';
                ctx.fillText(`${lon}°E`, x, h - 2);
            }
        }

        if (historicalWaypoints && historicalWaypoints.length > 1) {
            ctx.strokeStyle = 'rgba(100, 200, 255, 0.4)';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            historicalWaypoints.forEach((wp, i) => {
                const x = this._lonToX(wp.longitude, mapBounds, w);
                const y = this._latToY(wp.latitude, mapBounds, h);
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            });
            ctx.stroke();
            ctx.setLineDash([]);

            historicalWaypoints.forEach(wp => {
                const x = this._lonToX(wp.longitude, mapBounds, w);
                const y = this._latToY(wp.latitude, mapBounds, h);
                ctx.fillStyle = 'rgba(100, 200, 255, 0.7)';
                ctx.beginPath();
                ctx.arc(x, y, 4, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = 'rgba(100, 200, 255, 0.6)';
                ctx.font = '9px Arial';
                ctx.textAlign = 'center';
                ctx.fillText(wp.name, x, y - 8);
            });
        }

        if (this.points.length > 1) {
            const endIdx = this.isPlaying ? this.currentPointIndex : this.points.length - 1;
            ctx.strokeStyle = '#ffd700';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i <= endIdx && i < this.points.length; i++) {
                const pt = this.points[i];
                const x = this._lonToX(pt.longitude || 120, mapBounds, w);
                const y = this._latToY(pt.calculated_latitude || 0, mapBounds, h);
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            ctx.stroke();

            for (let i = 0; i <= endIdx && i < this.points.length; i++) {
                const pt = this.points[i];
                const x = this._lonToX(pt.longitude || 120, mapBounds, w);
                const y = this._latToY(pt.calculated_latitude || 0, mapBounds, h);
                ctx.fillStyle = i === endIdx ? '#ff6b6b' : 'rgba(255, 215, 0, 0.6)';
                ctx.beginPath();
                ctx.arc(x, y, i === endIdx ? 5 : 2.5, 0, Math.PI * 2);
                ctx.fill();
            }

            if (this.isPlaying && endIdx < this.points.length) {
                const pt = this.points[endIdx];
                const x = this._lonToX(pt.longitude || 120, mapBounds, w);
                const y = this._latToY(pt.calculated_latitude || 0, mapBounds, h);
                ctx.fillStyle = '#ff6b6b';
                ctx.font = '10px Arial';
                ctx.textAlign = 'left';
                const latDir = pt.calculated_latitude >= 0 ? 'N' : 'S';
                ctx.fillText(`${Math.abs(pt.calculated_latitude || 0).toFixed(1)}°${latDir}`, x + 8, y - 5);
            }
        }

        if (this.comparisonResult && this.comparisonResult.similarity !== undefined) {
            const sim = this.comparisonResult.similarity;
            const simColor = sim > 0.7 ? '#4ade80' : sim > 0.4 ? '#f59e0b' : '#f87171';
            ctx.fillStyle = 'rgba(0,0,0,0.7)';
            ctx.fillRect(w - 130, 5, 125, 45);
            ctx.strokeStyle = simColor;
            ctx.strokeRect(w - 130, 5, 125, 45);
            ctx.fillStyle = simColor;
            ctx.font = 'bold 11px Arial';
            ctx.textAlign = 'left';
            ctx.fillText(`相似度: ${(sim * 100).toFixed(1)}%`, w - 122, 22);
            ctx.font = '10px Arial';
            ctx.fillText(this.comparisonResult.message, w - 122, 40);
        }

        if (this.isPlaying) {
            ctx.fillStyle = 'rgba(255, 50, 50, 0.8)';
            ctx.beginPath();
            ctx.arc(15, 15, 6, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    _calculateMapBounds(historicalWaypoints) {
        let minLat = 90, maxLat = -90, minLon = 180, maxLon = 0;

        this.points.forEach(pt => {
            const lat = pt.calculated_latitude || 0;
            const lon = pt.longitude || 120;
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
            if (lon < minLon) minLon = lon;
            if (lon > maxLon) maxLon = lon;
        });

        if (historicalWaypoints) {
            historicalWaypoints.forEach(wp => {
                if (wp.latitude < minLat) minLat = wp.latitude;
                if (wp.latitude > maxLat) maxLat = wp.latitude;
                if (wp.longitude < minLon) minLon = wp.longitude;
                if (wp.longitude > maxLon) maxLon = wp.longitude;
            });
        }

        const latPad = Math.max((maxLat - minLat) * 0.15, 5);
        const lonPad = Math.max((maxLon - minLon) * 0.15, 5);
        return { minLat: minLat - latPad, maxLat: maxLat + latPad, minLon: minLon - lonPad, maxLon: maxLon + lonPad };
    }

    _latToY(lat, bounds, h) {
        return ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * h;
    }

    _lonToX(lon, bounds, w) {
        return ((lon - bounds.minLon) / (bounds.maxLon - bounds.minLon)) * w;
    }
}

class Renderer {
    constructor(gameCanvas, astrolabeCanvas, routeCanvas) {
        this.gameCanvas = gameCanvas;
        this.gameCtx = gameCanvas.getContext('2d');
        this.routeCanvas = routeCanvas;
        this.routeCtx = routeCanvas.getContext('2d');

        this.starField = new StarFieldRenderer(gameCanvas);
        this.astrolabeRenderer = new AstrolabeRenderer(astrolabeCanvas);

        this.waveOffset = 0;
        this.shipBaseX = this.gameCanvas.width * 0.3;
        this.shipBaseY = this.gameCanvas.height * 0.72;
        this.shipOffsetY = 0;
        this.shipTargetOffsetY = 0;
    }

    updateShipPosition(targetLatitude, calculatedLatitude) {
        if (calculatedLatitude !== null) {
            this.shipTargetOffsetY = ((calculatedLatitude - targetLatitude) / 90) * (this.gameCanvas.height * 0.25);
        }
        this.shipOffsetY += (this.shipTargetOffsetY - this.shipOffsetY) * 0.05;
    }

    advanceWaves() {
        this.waveOffset += 2;
    }

    drawFrame(nav, weather, trajectory) {
        this.advanceWaves();
        weather.updateClouds(this.gameCanvas.width);
        this.updateShipPosition(nav.targetLatitude, nav.calculatedLatitude);

        const ctx = this.gameCtx;
        ctx.clearRect(0, 0, this.gameCanvas.width, this.gameCanvas.height);

        this.starField.drawSky(nav, weather);
        this._drawClouds(ctx, weather);
        this._drawCelestialBody(ctx, nav, weather);
        this._drawHorizon(ctx);
        this._drawSea(ctx, weather);
        this._drawShip(ctx, nav, weather);
        this._drawAltitudeGuide(ctx, nav, weather);
        this.astrolabeRenderer.draw(nav.altitude, weather);
    }

    _drawCelestialBody(ctx, nav, weather) {
        const width = this.gameCanvas.width;
        const height = this.gameCanvas.height;
        const wp = weather.props;

        if (weather.current === '阴天') {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.font = '16px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('☁️ 天体被云层遮挡，无法观测', width * 0.5, height * 0.3);
            return;
        }

        const bodyY = height * 0.65 - (nav.altitude / 90) * (height * 0.55);
        const bodyX = width * 0.5;

        ctx.globalAlpha = wp.bodyOpacity;

        if (nav.selectedCelestial === '太阳') {
            const g = ctx.createRadialGradient(bodyX, bodyY, 0, bodyX, bodyY, 50);
            g.addColorStop(0, 'rgba(255, 255, 200, 1)');
            g.addColorStop(0.3, 'rgba(255, 200, 50, 0.8)');
            g.addColorStop(1, 'rgba(255, 150, 0, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(bodyX, bodyY, 50, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(bodyX, bodyY, 30, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 200, 50, 0.5)';
            ctx.lineWidth = 2;
            for (let i = 0; i < 12; i++) {
                const angle = (i / 12) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(bodyX + Math.cos(angle) * 35, bodyY + Math.sin(angle) * 35);
                ctx.lineTo(bodyX + Math.cos(angle) * 55, bodyY + Math.sin(angle) * 55);
                ctx.stroke();
            }
        } else {
            const g = ctx.createRadialGradient(bodyX, bodyY, 0, bodyX, bodyY, 25);
            g.addColorStop(0, 'rgba(255, 255, 255, 1)');
            g.addColorStop(0.3, 'rgba(200, 200, 255, 0.6)');
            g.addColorStop(1, 'rgba(100, 100, 255, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(bodyX, bodyY, 25, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(bodyX, bodyY, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 200, 0.8)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(bodyX - 15, bodyY); ctx.lineTo(bodyX + 15, bodyY);
            ctx.moveTo(bodyX, bodyY - 15); ctx.lineTo(bodyX, bodyY + 15);
            ctx.stroke();
        }

        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255, 215, 0, 0.3)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(bodyX, bodyY);
        ctx.lineTo(this.shipBaseX, this.shipBaseY + this.shipOffsetY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#ffd700';
        ctx.font = '14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`🌟 ${nav.selectedCelestial}`, bodyX, bodyY - 35);
    }

    _drawClouds(ctx, weather) {
        if (weather.current === '晴朗') return;
        const opacity = weather.current === '阴天' ? 0.85 : 0.5;
        const count = weather.current === '阴天' ? weather.clouds.length : Math.floor(weather.clouds.length / 2);

        for (let i = 0; i < count; i++) {
            const c = weather.clouds[i];
            ctx.fillStyle = `rgba(180, 180, 190, ${c.opacity * opacity})`;
            ctx.beginPath();
            ctx.ellipse(c.x, c.y, c.width / 2, c.height / 2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(160, 160, 175, ${c.opacity * opacity * 0.7})`;
            ctx.beginPath();
            ctx.ellipse(c.x - c.width * 0.25, c.y + 5, c.width * 0.35, c.height * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(c.x + c.width * 0.2, c.y - 3, c.width * 0.3, c.height * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    _drawHorizon(ctx) {
        const width = this.gameCanvas.width;
        const height = this.gameCanvas.height;
        const horizonY = height * 0.65;
        const g = ctx.createLinearGradient(0, horizonY, 0, horizonY + 30);
        g.addColorStop(0, 'rgba(100, 150, 200, 0.8)');
        g.addColorStop(1, 'rgba(50, 100, 150, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, horizonY, width, 30);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, horizonY); ctx.lineTo(width, horizonY);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.font = '12px Arial';
        ctx.textAlign = 'left';
        ctx.fillText('← 地平线 →', 20, horizonY - 10);
    }

    _drawSea(ctx, weather) {
        const width = this.gameCanvas.width;
        const height = this.gameCanvas.height;
        const horizonY = height * 0.65;
        const g = ctx.createLinearGradient(0, horizonY, 0, height);
        if (weather.current === '阴天') { g.addColorStop(0, '#2a3a4a'); g.addColorStop(0.5, '#1e2e3e'); g.addColorStop(1, '#121e2a'); }
        else { g.addColorStop(0, '#1e5799'); g.addColorStop(0.5, '#1a4d8a'); g.addColorStop(1, '#0d2c4a'); }
        ctx.fillStyle = g;
        ctx.fillRect(0, horizonY, width, height - horizonY);
        ctx.strokeStyle = weather.current === '阴天' ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.15)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 8; i++) {
            const y = horizonY + 20 + i * 25;
            ctx.beginPath();
            for (let x = 0; x < width; x += 10) {
                const wy = y + Math.sin((x + this.waveOffset) * 0.02) * 3;
                if (x === 0) ctx.moveTo(x, wy); else ctx.lineTo(x, wy);
            }
            ctx.stroke();
        }
    }

    _drawShip(ctx, nav, weather) {
        const width = this.gameCanvas.width;
        const shipX = this.shipBaseX;
        const baseY = this.shipBaseY + this.shipOffsetY;

        ctx.save();
        ctx.translate(shipX, baseY);
        ctx.rotate(Math.sin(this.waveOffset * 0.05) * 2 * Math.PI / 180);

        ctx.fillStyle = '#8B4513';
        ctx.beginPath();
        ctx.moveTo(-60, 0);
        ctx.quadraticCurveTo(-70, 15, -50, 30);
        ctx.lineTo(50, 30);
        ctx.quadraticCurveTo(70, 15, 60, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#654321';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#5D3A1A';
        ctx.fillRect(-45, 5, 90, 5);
        ctx.fillRect(-40, 15, 80, 5);
        ctx.fillStyle = '#654321';
        ctx.fillRect(-8, -50, 8, 50);
        ctx.fillStyle = '#f5f5dc';
        ctx.beginPath();
        ctx.moveTo(0, -45); ctx.lineTo(40, -10); ctx.lineTo(0, -15);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#8B4513';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#8B0000';
        ctx.beginPath();
        ctx.moveTo(0, -50); ctx.lineTo(25, -40); ctx.lineTo(0, -35);
        ctx.closePath();
        ctx.fill();

        ctx.restore();

        const astrolabeX = width * 0.8;
        const astrolabeY = baseY - 20;
        ctx.save();
        ctx.translate(astrolabeX, astrolabeY);
        ctx.strokeStyle = '#ffd700';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 35, 0, Math.PI * 2);
        ctx.stroke();
        const handAngle = (nav.altitude / 90) * Math.PI - Math.PI / 2;
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(handAngle) * 30, Math.sin(handAngle) * 30);
        ctx.stroke();
        ctx.fillStyle = '#ffd700';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (weather.current === '阴天') {
            ctx.fillStyle = '#f87171';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('⚠️ 阴天无法观测', astrolabeX, astrolabeY + 50);
        } else {
            ctx.fillStyle = '#ffd700';
            ctx.font = '12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('📐 星盘观测中', astrolabeX, astrolabeY + 50);
        }

        if (nav.calculatedLatitude !== null) {
            const dev = nav.getDeviation();
            if (Math.abs(dev) > 2) {
                ctx.fillStyle = dev > 0 ? '#f87171' : '#4ade80';
                ctx.font = 'bold 16px Arial';
                ctx.textAlign = 'center';
                ctx.fillText(dev > 0 ? '↑偏北' : '↓偏南', shipX + 70, baseY - 10);
                ctx.fillStyle = '#fff';
                ctx.font = '12px Arial';
                ctx.fillText(`${Math.abs(dev).toFixed(1)}°`, shipX + 70, baseY + 8);
            }
        }
    }

    _drawAltitudeGuide(ctx, nav, weather) {
        if (weather.current === '阴天') return;
        const width = this.gameCanvas.width;
        const height = this.gameCanvas.height;
        const startX = this.shipBaseX;
        const startY = this.shipBaseY + this.shipOffsetY;
        const bodyX = width * 0.5;
        const bodyY = height * 0.65 - (nav.altitude / 90) * (height * 0.55);

        ctx.strokeStyle = `rgba(255, 107, 107, ${weather.current === '多云' ? 0.3 : 0.6})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 4]);
        ctx.beginPath();
        ctx.moveTo(startX, startY); ctx.lineTo(bodyX, bodyY);
        ctx.stroke();
        ctx.setLineDash([]);

        const midX = (startX + bodyX) / 2;
        const midY = (startY + bodyY) / 2;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(midX - 30, midY - 15, 60, 30);
        ctx.strokeStyle = '#ffd700';
        ctx.strokeRect(midX - 30, midY - 15, 60, 30);
        ctx.fillStyle = '#ffd700';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`${nav.altitude}°`, midX, midY + 5);
    }

    drawRouteVisual(nav, trajectory) {
        const ctx = this.routeCtx;
        const width = this.routeCanvas.width;
        const height = this.routeCanvas.height;
        ctx.clearRect(0, 0, width, height);

        ctx.fillStyle = 'rgba(0, 100, 150, 0.3)';
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const x = (width / 5) * i;
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
        }

        const targetX = width / 2;
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.moveTo(targetX, 10); ctx.lineTo(targetX - 10, 25); ctx.lineTo(targetX + 10, 25);
        ctx.closePath();
        ctx.fill();
        ctx.font = '11px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`目标: ${nav.targetLatitude}°N`, targetX, 38);

        if (trajectory.hasWaypoints()) {
            ctx.strokeStyle = 'rgba(255, 215, 0, 0.4)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            trajectory.waypoints.forEach((pt, i) => {
                const px = ((pt.latitude + 90) / 180) * width;
                const py = 45 + (i / trajectory.waypoints.length) * (height - 55);
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            });
            ctx.stroke();
        }

        if (nav.calculatedLatitude !== null) {
            const shipX = ((Math.max(-90, Math.min(90, nav.calculatedLatitude)) + 90) / 180) * width;
            ctx.strokeStyle = 'rgba(255, 215, 0, 0.5)';
            ctx.setLineDash([5, 5]);
            ctx.beginPath(); ctx.moveTo(shipX, 40); ctx.lineTo(shipX, height - 15); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#ffd700';
            ctx.font = '20px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('🚢', shipX, height - 5);
        }
    }
}

class AstrolabeGame {
    constructor() {
        this.nav = new NavigationModel();
        this.weather = new WeatherSystem();
        this.trajectory = new TrajectoryStore();
        this.replay = new RouteReplayModule();
        this.renderer = new Renderer(
            document.getElementById('gameCanvas'),
            document.getElementById('astrolabeCanvas'),
            document.getElementById('routeCanvas')
        );

        this.init();
    }

    init() {
        this._bindEvents();
        this._bindAstrolabeDrag();
        this._updateTime();
        this._loadLogs();
        this._loadHistoricalRoutes();
        this._loadReplayTimeline();
        this._animate();
        setInterval(() => this._updateTime(), 1000);
    }

    _bindAstrolabeDrag() {
        const canvas = document.getElementById('astrolabeCanvas');
        const ar = this.renderer.astrolabeRenderer;

        canvas.addEventListener('mousedown', (e) => {
            if (ar.onMouseDown(e)) {
                e.preventDefault();
            }
        });

        canvas.addEventListener('mousemove', (e) => {
            if (ar.onMouseMove(e)) {
                if (ar.altitudeFromDrag !== null) {
                    this.nav.setAltitude(Math.round(ar.altitudeFromDrag * 2) / 2);
                    document.getElementById('altitudeSlider').value = this.nav.altitude;
                    document.getElementById('altitudeValue').textContent = this.nav.altitude;
                }
            }
        });

        canvas.addEventListener('mouseup', () => {
            const alt = ar.onMouseUp();
            if (alt !== null) {
                this.nav.setAltitude(Math.round(alt * 2) / 2);
                document.getElementById('altitudeSlider').value = this.nav.altitude;
                document.getElementById('altitudeValue').textContent = this.nav.altitude;
            }
        });

        canvas.addEventListener('mouseleave', () => {
            ar.onMouseUp();
        });

        canvas.addEventListener('touchstart', (e) => {
            if (ar.onMouseDown(e)) {
                e.preventDefault();
            }
        }, { passive: false });

        canvas.addEventListener('touchmove', (e) => {
            if (ar.onMouseMove(e)) {
                e.preventDefault();
                if (ar.altitudeFromDrag !== null) {
                    this.nav.setAltitude(Math.round(ar.altitudeFromDrag * 2) / 2);
                    document.getElementById('altitudeSlider').value = this.nav.altitude;
                    document.getElementById('altitudeValue').textContent = this.nav.altitude;
                }
            }
        }, { passive: false });

        canvas.addEventListener('touchend', () => {
            const alt = ar.onMouseUp();
            if (alt !== null) {
                this.nav.setAltitude(Math.round(alt * 2) / 2);
                document.getElementById('altitudeSlider').value = this.nav.altitude;
                document.getElementById('altitudeValue').textContent = this.nav.altitude;
            }
        });
    }

    _bindEvents() {
        document.querySelectorAll('.celestial-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.celestial-btn').forEach(b => b.classList.remove('active'));
                e.currentTarget.classList.add('active');
                this.nav.selectCelestial(e.currentTarget.dataset.body, parseFloat(e.currentTarget.dataset.declination));
                this._resetDisplay();
            });
        });

        document.getElementById('altitudeSlider').addEventListener('input', (e) => {
            this.nav.setAltitude(parseFloat(e.target.value));
            document.getElementById('altitudeValue').textContent = this.nav.altitude;
        });

        document.getElementById('calculateBtn').addEventListener('click', () => this._measure());
        document.getElementById('saveLogBtn').addEventListener('click', () => this._saveLog());
        document.getElementById('exportLogsBtn').addEventListener('click', () => this.trajectory.exportCSV());

        document.querySelectorAll('.weather-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.weather.setWeather(e.currentTarget.dataset.weather);
                this.weather.syncButtons();
                this.weather.updateIndicator();
                this._resetDisplay();
            });
        });

        const replayPlayBtn = document.getElementById('replayPlayBtn');
        const replayPauseBtn = document.getElementById('replayPauseBtn');
        const replayStopBtn = document.getElementById('replayStopBtn');
        const replaySpeedSelect = document.getElementById('replaySpeed');
        const replayTimeline = document.getElementById('replayTimeline');
        const compareRouteBtn = document.getElementById('compareRouteBtn');

        if (replayPlayBtn) replayPlayBtn.addEventListener('click', () => this._startReplay());
        if (replayPauseBtn) replayPauseBtn.addEventListener('click', () => this._pauseReplay());
        if (replayStopBtn) replayStopBtn.addEventListener('click', () => this._stopReplay());
        if (replaySpeedSelect) replaySpeedSelect.addEventListener('change', (e) => {
            this.replay.setSpeed(parseFloat(e.target.value));
        });
        if (replayTimeline) replayTimeline.addEventListener('input', (e) => {
            this.replay.seekTo(parseFloat(e.target.value) / 100);
            this._drawReplayFrame();
        });
        if (compareRouteBtn) compareRouteBtn.addEventListener('click', () => this._compareRoute());
    }

    _resetDisplay() {
        this.nav.reset();
        document.getElementById('resultDisplay').innerHTML = '<p>等待测量...</p>';
        document.getElementById('resultDisplay').className = 'result-display';
        document.getElementById('saveLogBtn').disabled = true;
        document.getElementById('currentLat').textContent = '--';
        document.getElementById('deviation').textContent = '--';
    }

    async _measure() {
        if (!this.weather.canObserve()) {
            document.getElementById('resultDisplay').innerHTML =
                `<div><p style="font-size:1.1em;color:#f87171;margin-bottom:8px;">✗ 观测失败</p>
                 <p style="color:#f87171;">${this.weather.props.description}，无法观测天体！</p>
                 <p style="color:#888;font-size:0.9em;margin-top:5px;">等待天气转好或使用推算航行</p></div>`;
            document.getElementById('resultDisplay').className = 'result-display error';
            return;
        }

        const result = await this.nav.measure(this.weather);

        if (result.blocked) {
            document.getElementById('resultDisplay').innerHTML =
                `<div><p style="font-size:1.1em;color:#f87171;">✗ ${result.blockReason}</p></div>`;
            document.getElementById('resultDisplay').className = 'result-display error';
            return;
        }

        const lat = result.calculatedLatitude;
        const latDir = lat >= 0 ? 'N' : 'S';
        const displayLat = `${Math.abs(lat).toFixed(2)}°${latDir}`;
        const errSign = result.measurementError >= 0 ? '+' : '';
        let weatherNote = this.weather.current === '多云' ?
            '<p style="color:#f59e0b;font-size:0.9em;">⚠️ 多云天气，观测精度降低</p>' : '';

        document.getElementById('resultDisplay').innerHTML = `
            <div>
                <p style="font-size:1.2em;color:#4ade80;margin-bottom:8px;">✓ 测量完成</p>
                <p>观测天体: <strong>${result.celestialBody}</strong></p>
                <p>高度角: <strong>${result.measuredAltitude.toFixed(1)}°</strong></p>
                <p>计算纬度: <strong style="color:#ffd700;font-size:1.3em;">${displayLat}</strong></p>
                <p style="color:#f59e0b;font-size:0.9em;">测量误差: ${errSign}${result.measurementError.toFixed(2)}°</p>
                ${weatherNote}
            </div>`;
        document.getElementById('resultDisplay').className = 'result-display success';

        document.getElementById('currentLat').textContent = displayLat;
        const devEl = document.getElementById('deviation');
        devEl.textContent = this.nav.getDeviationDisplay();
        devEl.style.color = Math.abs(this.nav.getDeviation()) > 5 ? '#f87171' : '#4ade80';

        document.getElementById('saveLogBtn').disabled = false;
        this.renderer.drawRouteVisual(this.nav, this.trajectory);
    }

    async _saveLog() {
        this.nav.advanceLongitude();
        await this.trajectory.save({
            celestial_body: this.nav.selectedCelestial,
            measured_altitude: this.nav.altitude,
            calculated_latitude: this.nav.calculatedLatitude,
            actual_latitude: this.nav.actualLatitude,
            deviation: this.nav.getDeviation(),
            ship_name: document.getElementById('shipName').value,
            weather: this.weather.current,
            measurement_error: this.nav.measurementError,
            longitude: this.nav.shipLongitude,
            heading: this.nav.getHeading(),
            notes: `天气:${this.weather.current} 误差:${this.nav.measurementError}°`
        });

        this.trajectory.add(this.nav.calculatedLatitude, this.nav.shipLongitude);
        await this._loadLogs();
        document.getElementById('saveLogBtn').disabled = true;
        this._loadReplayTimeline();
    }

    async _loadLogs() {
        const logs = await this.trajectory.load(10);
        const container = document.getElementById('logsContainer');
        if (!logs || logs.length === 0) { container.innerHTML = '<p class="empty-logs">暂无导航记录</p>'; return; }
        container.innerHTML = logs.map(log => {
            const latDir = log.calculated_latitude >= 0 ? 'N' : 'S';
            const displayLat = `${Math.abs(log.calculated_latitude).toFixed(2)}°${latDir}`;
            const wi = log.weather === '晴朗' ? '☀️' : log.weather === '多云' ? '⛅' : '☁️';
            return `<div class="log-entry"><div class="log-entry-header">
                <strong style="color:#ffd700;">🚢 ${log.ship_name}</strong>
                <span style="color:#888;font-size:0.9em;">${log.timestamp}</span></div>
                <div class="log-entry-body">
                <span>🌟 ${log.celestial_body}</span><span>📐 ${log.measured_altitude.toFixed(1)}°</span>
                <span>📍 ${displayLat}</span><span>${wi} ${log.weather || '晴朗'}</span></div></div>`;
        }).join('');
    }

    async _loadHistoricalRoutes() {
        const routes = await this.replay.loadHistoricalRoutes();
        const select = document.getElementById('historicalRouteSelect');
        if (!select) return;
        select.innerHTML = '<option value="">-- 选择历史航线 --</option>';
        routes.forEach(r => {
            const opt = document.createElement('option');
            opt.value = r.id;
            opt.textContent = `${r.name} (${r.era})`;
            select.appendChild(opt);
        });
    }

    async _loadReplayTimeline() {
        await this.replay.loadTimeline();
        this._drawReplayFrame();
    }

    _startReplay() {
        if (this.replay.points.length === 0) {
            this._loadReplayTimeline().then(() => {
                this.replay.play();
            });
            return;
        }
        this.replay.play();
    }

    _pauseReplay() {
        this.replay.pause();
    }

    _stopReplay() {
        this.replay.stop();
        this._drawReplayFrame();
    }

    async _compareRoute() {
        const select = document.getElementById('historicalRouteSelect');
        if (!select || !select.value) return;
        const routeId = parseInt(select.value);

        let historicalWaypoints = [];
        try {
            const response = await fetch(`/api/ancient-routes/${routeId}/waypoints`);
            historicalWaypoints = await response.json();
        } catch (e) {
            console.error('加载历史航路点失败:', e);
        }

        await this.replay.compareWithHistorical(routeId);

        const replayCanvas = document.getElementById('replayCanvas');
        if (replayCanvas) {
            this.replay.drawReplayCanvas(replayCanvas, historicalWaypoints);
        }

        const analysisDiv = document.getElementById('analysisResult');
        if (analysisDiv && this.replay.comparisonResult) {
            const cr = this.replay.comparisonResult;
            const simColor = cr.similarity > 0.7 ? '#4ade80' : cr.similarity > 0.4 ? '#f59e0b' : '#f87171';
            analysisDiv.innerHTML = `<p style="color:${simColor};">相似度: ${(cr.similarity * 100).toFixed(1)}%</p>
                <p style="font-size:0.9em;color:#aaa;">${cr.message}</p>
                <p style="font-size:0.85em;color:#888;">平均偏移: ${cr.avgDeviation?.toFixed(2) || '--'}° | 最近点: ${cr.closestPoints || 0}个</p>`;
        }
    }

    _drawReplayFrame() {
        const replayCanvas = document.getElementById('replayCanvas');
        if (!replayCanvas) return;

        const select = document.getElementById('historicalRouteSelect');
        let historicalWaypoints = [];
        if (select && select.value) {
            const routeId = parseInt(select.value);
            fetch(`/api/ancient-routes/${routeId}/waypoints`)
                .then(r => r.json())
                .then(wps => {
                    this.replay.drawReplayCanvas(replayCanvas, wps);
                })
                .catch(() => {
                    this.replay.drawReplayCanvas(replayCanvas, []);
                });
        } else {
            this.replay.drawReplayCanvas(replayCanvas, []);
        }

        const progress = document.getElementById('replayProgress');
        if (progress) {
            progress.textContent = `${this.replay.currentPointIndex + 1}/${this.replay.points.length}`;
        }
    }

    _updateTime() {
        document.getElementById('currentTime').textContent = `🕐 ${new Date().toLocaleTimeString('zh-CN')}`;
    }

    _animate() {
        this.weather.update();
        this.renderer.drawFrame(this.nav, this.weather, this.trajectory);

        if (this.replay.isPlaying) {
            const continued = this.replay.advance();
            this._drawReplayFrame();
            if (!continued) {
                const replayPlayBtn = document.getElementById('replayPlayBtn');
                if (replayPlayBtn) replayPlayBtn.textContent = '▶ 回放';
            }
        }

        requestAnimationFrame(() => this._animate());
    }
}

document.addEventListener('DOMContentLoaded', () => new AstrolabeGame());
