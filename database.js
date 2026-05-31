const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'navigation.db');
const db = new sqlite3.Database(dbPath);

function initDatabase() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`
        CREATE TABLE IF NOT EXISTS celestial_bodies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          type TEXT NOT NULL,
          declination REAL NOT NULL,
          right_ascension REAL,
          description TEXT
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS navigation_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
          celestial_body TEXT NOT NULL,
          measured_altitude REAL NOT NULL,
          calculated_latitude REAL NOT NULL,
          actual_latitude REAL,
          deviation REAL,
          ship_name TEXT,
          weather TEXT DEFAULT '晴朗',
          measurement_error REAL,
          longitude REAL,
          heading TEXT,
          notes TEXT
        )
      `);

      db.run(`ALTER TABLE navigation_logs ADD COLUMN IF NOT EXISTS weather TEXT DEFAULT '晴朗'`, () => {});
      db.run(`ALTER TABLE navigation_logs ADD COLUMN IF NOT EXISTS measurement_error REAL`, () => {});
      db.run(`ALTER TABLE navigation_logs ADD COLUMN IF NOT EXISTS longitude REAL`, () => {});
      db.run(`ALTER TABLE navigation_logs ADD COLUMN IF NOT EXISTS heading TEXT`, () => {});

      db.run(`
        CREATE TABLE IF NOT EXISTS ancient_routes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          era TEXT NOT NULL,
          origin TEXT NOT NULL,
          destination TEXT NOT NULL,
          distance_nautical_miles REAL,
          description TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS route_waypoints (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          route_id INTEGER NOT NULL,
          sequence INTEGER NOT NULL,
          name TEXT NOT NULL,
          latitude REAL NOT NULL,
          longitude REAL NOT NULL,
          celestial_reference TEXT,
          altitude_angle REAL,
          notes TEXT,
          FOREIGN KEY (route_id) REFERENCES ancient_routes(id)
        )
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS navigation_analysis (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          route_id INTEGER,
          session_id TEXT,
          total_observations INTEGER DEFAULT 0,
          avg_measurement_error REAL,
          max_deviation REAL,
          avg_deviation REAL,
          route_efficiency REAL,
          weather_distribution TEXT,
          celestial_usage TEXT,
          analysis_summary TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (route_id) REFERENCES ancient_routes(id)
        )
      `);

      const insertCelestial = db.prepare(`
        INSERT OR IGNORE INTO celestial_bodies (name, type, declination, right_ascension, description)
        VALUES (?, ?, ?, ?, ?)
      `);

      const celestials = [
        ['北极星', 'star', 89.2641, 2.5302, '北极星是最靠近北天极的恒星，古代航海重要导航星'],
        ['太阳', 'sun', 23.44, 0, '太阳，白昼导航的主要天体'],
        ['织女星', 'star', 38.7837, 18.6156, '天琴座α星，夏季大三角之一'],
        ['天狼星', 'star', -16.7161, 6.7525, '大犬座α星，夜空中最亮的恒星']
      ];

      let completed = 0;
      const totalTasks = celestials.length;

      celestials.forEach(c => {
        insertCelestial.run(c[0], c[1], c[2], c[3], c[4], (err) => {
          if (err) console.error(err);
          completed++;
          if (completed >= totalTasks) {
            _seedAncientRoutes().then(() => {
              console.log('数据库初始化完成');
              resolve();
            }).catch(reject);
          }
        });
      });

      insertCelestial.finalize();
    });
  });
}

function _seedAncientRoutes() {
  return new Promise((resolve, reject) => {
    db.get('SELECT COUNT(*) as cnt FROM ancient_routes', (err, row) => {
      if (err) { reject(err); return; }
      if (row.cnt > 0) { resolve(); return; }

      const routes = [
        { name: '郑和下西洋（第一航次）', era: '明朝', origin: '刘家港', destination: '占城', distance: 2800, description: '1405年郑和首次远航，从太仓刘家港出发至越南占城', waypoints: [
          { name: '刘家港', lat: 31.45, lon: 121.20, ref: '北极星', alt: 31.5, notes: '出发港' },
          { name: '福州', lat: 26.07, lon: 119.30, ref: '北极星', alt: 26.0, notes: '沿海补给' },
          { name: '占城', lat: 12.67, lon: 108.03, ref: '北极星', alt: 12.5, notes: '目的地' }
        ]},
        { name: '郑和下西洋（第二航次）', era: '明朝', origin: '占城', destination: '锡兰山', distance: 2100, description: '经满剌加至锡兰山（斯里兰卡），横跨孟加拉湾', waypoints: [
          { name: '占城', lat: 12.67, lon: 108.03, ref: '北极星', alt: 12.5, notes: '起点' },
          { name: '满剌加', lat: 2.20, lon: 102.25, ref: '北极星', alt: 2.0, notes: '马六甲海峡' },
          { name: '锡兰山', lat: 7.87, lon: 80.77, ref: '北极星', alt: 7.5, notes: '斯里兰卡' }
        ]},
        { name: '海上丝绸之路（泉州-波斯湾）', era: '宋元', origin: '泉州', destination: '忽鲁谟斯', distance: 5800, description: '宋元时期海上丝绸之路主干航线，连接中国与波斯湾', waypoints: [
          { name: '泉州', lat: 24.87, lon: 118.68, ref: '北极星', alt: 24.5, notes: '东方大港' },
          { name: '广州', lat: 23.13, lon: 113.26, ref: '北极星', alt: 23.0, notes: '南方枢纽' },
          { name: '三佛齐', lat: -2.50, lon: 104.75, ref: '太阳', alt: 72.0, notes: '苏门答腊巨港' },
          { name: '忽鲁谟斯', lat: 27.18, lon: 56.27, ref: '北极星', alt: 27.0, notes: '波斯湾入口' }
        ]},
        { name: '鉴真东渡', era: '唐朝', origin: '扬州', destination: '奈良', distance: 900, description: '753年鉴真第六次东渡成功，抵达日本奈良', waypoints: [
          { name: '扬州', lat: 32.39, lon: 119.42, ref: '北极星', alt: 32.5, notes: '出发地' },
          { name: '明州', lat: 29.87, lon: 121.55, ref: '北极星', alt: 30.0, notes: '宁波港' },
          { name: '萨摩', lat: 31.60, lon: 130.55, ref: '北极星', alt: 31.5, notes: '日本鹿儿岛' },
          { name: '奈良', lat: 34.68, lon: 135.80, ref: '北极星', alt: 34.5, notes: '目的地' }
        ]},
        { name: '徐福东渡', era: '秦朝', origin: '琅琊', destination: '蓬莱（传）', distance: 600, description: '公元前219年徐福率童男女东渡求仙，传至日本', waypoints: [
          { name: '琅琊', lat: 35.60, lon: 119.70, ref: '北极星', alt: 35.5, notes: '山东胶南' },
          { name: '蓬莱', lat: 37.80, lon: 120.75, ref: '北极星', alt: 37.5, notes: '山东蓬莱' },
          { name: '对马岛', lat: 34.20, lon: 129.30, ref: '北极星', alt: 34.0, notes: '日本对马' }
        ]},
        { name: '法显归国航路', era: '东晋', origin: '多摩梨帝国', destination: '青岛', distance: 4500, description: '411年法显自印度海路归国，历经风暴漂流至青岛', waypoints: [
          { name: '多摩梨帝国', lat: 21.50, lon: 87.00, ref: '北极星', alt: 21.5, notes: '印度加尔各答' },
          { name: '师子国', lat: 7.87, lon: 80.77, ref: '北极星', alt: 7.5, notes: '斯里兰卡' },
          { name: '耶婆提', lat: -6.00, lon: 106.00, ref: '太阳', alt: 70.0, notes: '爪哇' },
          { name: '青岛', lat: 36.07, lon: 120.38, ref: '北极星', alt: 36.0, notes: '长广郡登陆' }
        ]}
      ];

      let routeIdx = 0;
      let waypointCount = 0;

      function insertNextRoute() {
        if (routeIdx >= routes.length) {
          console.log(`古代航线种子数据插入完成: ${routes.length}条航线, ${waypointCount}个航路点`);
          resolve();
          return;
        }

        const r = routes[routeIdx];
        db.run(
          'INSERT INTO ancient_routes (name, era, origin, destination, distance_nautical_miles, description) VALUES (?, ?, ?, ?, ?, ?)',
          [r.name, r.era, r.origin, r.destination, r.distance, r.description],
          function(err) {
            if (err) { console.error('插入航线失败:', err); routeIdx++; insertNextRoute(); return; }

            const routeId = this.lastID;
            const wpStmt = db.prepare(
              'INSERT INTO route_waypoints (route_id, sequence, name, latitude, longitude, celestial_reference, altitude_angle, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            );

            r.waypoints.forEach((wp, seq) => {
              wpStmt.run(routeId, seq + 1, wp.name, wp.lat, wp.lon, wp.ref, wp.alt, wp.notes);
              waypointCount++;
            });

            wpStmt.finalize();
            routeIdx++;
            insertNextRoute();
          }
        );
      }

      insertNextRoute();
    });
  });
}

function getCelestialBodies() {
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM celestial_bodies', (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function addNavigationLog(log) {
  return new Promise((resolve, reject) => {
    const stmt = db.prepare(`
      INSERT INTO navigation_logs 
      (celestial_body, measured_altitude, calculated_latitude, actual_latitude, deviation, ship_name, weather, measurement_error, longitude, heading, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      log.celestial_body,
      log.measured_altitude,
      log.calculated_latitude,
      log.actual_latitude,
      log.deviation,
      log.ship_name || '未命名',
      log.weather || '晴朗',
      log.measurement_error || 0,
      log.longitude || null,
      log.heading || null,
      log.notes || '',
      function(err) {
        if (err) reject(err);
        else resolve({ lastInsertRowid: this.lastID });
      }
    );

    stmt.finalize();
  });
}

function getNavigationLogs(limit = 20) {
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM navigation_logs ORDER BY timestamp DESC LIMIT ?', [limit], (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getRouteTrack(shipName = null) {
  return new Promise((resolve, reject) => {
    let query = 'SELECT * FROM navigation_logs';
    let params = [];
    if (shipName) {
      query += ' WHERE ship_name = ?';
      params.push(shipName);
    }
    query += ' ORDER BY timestamp ASC';
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getAncientRoutes() {
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM ancient_routes ORDER BY id', (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getRouteWaypoints(routeId) {
  return new Promise((resolve, reject) => {
    db.all('SELECT * FROM route_waypoints WHERE route_id = ? ORDER BY sequence', [routeId], (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getRouteDetail(routeId) {
  return new Promise((resolve, reject) => {
    db.get('SELECT * FROM ancient_routes WHERE id = ?', [routeId], (err, route) => {
      if (err) { reject(err); return; }
      if (!route) { resolve(null); return; }
      db.all('SELECT * FROM route_waypoints WHERE route_id = ? ORDER BY sequence', [routeId], (err2, waypoints) => {
        if (err2) { reject(err2); return; }
        resolve({ ...route, waypoints });
      });
    });
  });
}

function getNavigationTimeline(shipName = null) {
  return new Promise((resolve, reject) => {
    let query = 'SELECT id, timestamp, calculated_latitude, longitude, celestial_body, weather, deviation, measurement_error FROM navigation_logs';
    let params = [];
    if (shipName) {
      query += ' WHERE ship_name = ?';
      params.push(shipName);
    }
    query += ' ORDER BY timestamp ASC';
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function analyzeNavigation(routeId = null, shipName = null) {
  return new Promise((resolve, reject) => {
    let query = 'SELECT * FROM navigation_logs';
    let params = [];
    const conditions = [];
    if (shipName) { conditions.push('ship_name = ?'); params.push(shipName); }
    if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
    query += ' ORDER BY timestamp ASC';

    db.all(query, params, (err, logs) => {
      if (err) { reject(err); return; }

      if (logs.length === 0) {
        resolve({
          totalObservations: 0,
          avgMeasurementError: null,
          maxDeviation: null,
          avgDeviation: null,
          routeEfficiency: null,
          weatherDistribution: {},
          celestialUsage: {},
          deviationTrend: [],
          analysisSummary: '暂无导航数据'
        });
        return;
      }

      const errors = logs.map(l => Math.abs(l.measurement_error || 0)).filter(e => !isNaN(e));
      const deviations = logs.map(l => Math.abs(l.deviation || 0)).filter(d => !isNaN(d));
      const avgErr = errors.length > 0 ? errors.reduce((a, b) => a + b, 0) / errors.length : 0;
      const maxDev = deviations.length > 0 ? Math.max(...deviations) : 0;
      const avgDev = deviations.length > 0 ? deviations.reduce((a, b) => a + b, 0) / deviations.length : 0;

      const weatherDist = {};
      logs.forEach(l => { weatherDist[l.weather || '晴朗'] = (weatherDist[l.weather || '晴朗'] || 0) + 1; });

      const celestialUsage = {};
      logs.forEach(l => { celestialUsage[l.celestial_body] = (celestialUsage[l.celestial_body] || 0) + 1; });

      let routeEfficiency = null;
      if (logs.length >= 2) {
        let totalActualDist = 0;
        let totalDirectDist = 0;
        for (let i = 1; i < logs.length; i++) {
          const dLat1 = (logs[i].calculated_latitude || 0) - (logs[i - 1].calculated_latitude || 0);
          const dLon1 = (logs[i].longitude || 0) - (logs[i - 1].longitude || 0);
          totalActualDist += Math.sqrt(dLat1 * dLat1 + dLon1 * dLon1);

          if (i === logs.length - 1) {
            const dLat = (logs[i].calculated_latitude || 0) - (logs[0].calculated_latitude || 0);
            const dLon = (logs[i].longitude || 0) - (logs[0].longitude || 0);
            totalDirectDist = Math.sqrt(dLat * dLat + dLon * dLon);
          }
        }
        if (totalActualDist > 0) routeEfficiency = totalDirectDist / totalActualDist;
      }

      const deviationTrend = logs.map((l, i) => ({
        index: i + 1,
        timestamp: l.timestamp,
        deviation: l.deviation || 0,
        absDeviation: Math.abs(l.deviation || 0)
      }));

      let summary = `共${logs.length}次观测，`;
      summary += `平均误差${avgErr.toFixed(2)}°，`;
      summary += `最大偏移${maxDev.toFixed(2)}°，`;
      summary += `平均偏移${avgDev.toFixed(2)}°。`;
      if (routeEfficiency !== null) summary += `航线效率${(routeEfficiency * 100).toFixed(1)}%。`;
      const dominantWeather = Object.entries(weatherDist).sort((a, b) => b[1] - a[1])[0];
      if (dominantWeather) summary += `主要天气：${dominantWeather[0]}(${dominantWeather[1]}次)。`;

      const analysis = {
        totalObservations: logs.length,
        avgMeasurementError: parseFloat(avgErr.toFixed(3)),
        maxDeviation: parseFloat(maxDev.toFixed(3)),
        avgDeviation: parseFloat(avgDev.toFixed(3)),
        routeEfficiency: routeEfficiency !== null ? parseFloat(routeEfficiency.toFixed(3)) : null,
        weatherDistribution: weatherDist,
        celestialUsage,
        deviationTrend,
        analysisSummary: summary
      };

      if (routeId) {
        db.run(
          `INSERT INTO navigation_analysis (route_id, total_observations, avg_measurement_error, max_deviation, avg_deviation, route_efficiency, weather_distribution, celestial_usage, analysis_summary)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [routeId, analysis.totalObservations, analysis.avgMeasurementError, analysis.maxDeviation, analysis.avgDeviation, analysis.routeEfficiency, JSON.stringify(weatherDist), JSON.stringify(celestialUsage), summary],
          (insErr) => { if (insErr) console.error('保存分析结果失败:', insErr); }
        );
      }

      resolve(analysis);
    });
  });
}

function compareRouteWithHistorical(logs, historicalRouteId) {
  return new Promise((resolve, reject) => {
    getRouteWaypoints(historicalRouteId).then(waypoints => {
      if (waypoints.length === 0 || logs.length === 0) {
        resolve({ comparison: null, message: '数据不足无法对比' });
        return;
      }

      let totalDeviation = 0;
      let closestCount = 0;
      let maxClosestDev = Infinity;

      logs.forEach(log => {
        let minDist = Infinity;
        waypoints.forEach(wp => {
          const dLat = (log.calculated_latitude || 0) - wp.latitude;
          const dLon = (log.longitude || 0) - wp.longitude;
          const dist = Math.sqrt(dLat * dLat + dLon * dLon);
          if (dist < minDist) minDist = dist;
        });
        totalDeviation += minDist;
        if (minDist < 5) closestCount++;
        if (minDist < maxClosestDev) maxClosestDev = minDist;
      });

      const avgDeviation = totalDeviation / logs.length;
      const similarity = Math.max(0, 1 - avgDeviation / 30);

      resolve({
        historicalRouteId,
        historicalWaypoints: waypoints.length,
        totalDeviation: parseFloat(totalDeviation.toFixed(3)),
        avgDeviation: parseFloat(avgDeviation.toFixed(3)),
        closestPoints: closestCount,
        closestPointDeviation: parseFloat(maxClosestDev.toFixed(3)),
        similarity: parseFloat(similarity.toFixed(3)),
        message: similarity > 0.7 ? '航线与历史航线高度相似' : similarity > 0.4 ? '航线与历史航线部分吻合' : '航线偏离历史航线较远'
      });
    }).catch(reject);
  });
}

module.exports = {
  initDatabase,
  getCelestialBodies,
  getNavigationLogs,
  addNavigationLog,
  getRouteTrack,
  getAncientRoutes,
  getRouteWaypoints,
  getRouteDetail,
  getNavigationTimeline,
  analyzeNavigation,
  compareRouteWithHistorical
};
