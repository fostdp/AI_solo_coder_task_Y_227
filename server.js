const express = require('express');
const cors = require('cors');
const path = require('path');
const {
  initDatabase, getCelestialBodies, addNavigationLog, getNavigationLogs, getRouteTrack,
  getAncientRoutes, getRouteWaypoints, getRouteDetail, getNavigationTimeline,
  analyzeNavigation, compareRouteWithHistorical
} = require('./database');
const { AncientNavigation, WeatherCondition, MeasurementError } = require('./navigation-framework');

const app = express();
const PORT = 5173;
const navigator = new AncientNavigation();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function startServer() {
  await initDatabase();

  app.get('/api/celestial-bodies', async (req, res) => {
    try {
      const bodies = await getCelestialBodies();
      res.json(bodies);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/navigate/observe', (req, res) => {
    try {
      const { celestialBodyName, altitude, weather } = req.body;
      const result = navigator.observe({ celestialBodyName, altitude, weather });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/calculate-latitude', (req, res) => {
    try {
      const { celestialBody, altitude, declination, weather } = req.body;
      const result = navigator.observe({ celestialBodyName: celestialBody, altitude, weather });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/navigate/log', async (req, res) => {
    try {
      const result = await addNavigationLog(req.body);
      res.json({ id: result.lastInsertRowid, success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/navigation-logs', async (req, res) => {
    try {
      const result = await addNavigationLog(req.body);
      res.json({ id: result.lastInsertRowid, success: true });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/navigation-logs', async (req, res) => {
    try {
      const limit = parseInt(req.query.limit) || 20;
      const logs = await getNavigationLogs(limit);
      res.json(logs);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/route-track', async (req, res) => {
    try {
      const shipName = req.query.ship_name || null;
      const waypoints = await getRouteTrack(shipName);

      let avgError = 0;
      if (waypoints.length > 0) {
        const errors = waypoints.map(w => Math.abs(w.measurement_error || 0)).filter(e => !isNaN(e));
        if (errors.length > 0) {
          avgError = errors.reduce((a, b) => a + b, 0) / errors.length;
        }
      }

      res.json({
        waypoints,
        totalWaypoints: waypoints.length,
        averageMeasurementError: parseFloat(avgError.toFixed(2)),
        trackSummary: waypoints.map(w => ({
          timestamp: w.timestamp,
          latitude: w.calculated_latitude,
          longitude: w.longitude,
          celestial_body: w.celestial_body,
          weather: w.weather,
          deviation: w.deviation,
          heading: w.heading
        }))
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/ancient-routes', async (req, res) => {
    try {
      const routes = await getAncientRoutes();
      res.json(routes);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/ancient-routes/:id', async (req, res) => {
    try {
      const route = await getRouteDetail(parseInt(req.params.id));
      if (!route) { res.status(404).json({ error: '航线不存在' }); return; }
      res.json(route);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/ancient-routes/:id/waypoints', async (req, res) => {
    try {
      const waypoints = await getRouteWaypoints(parseInt(req.params.id));
      res.json(waypoints);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/navigation/timeline', async (req, res) => {
    try {
      const shipName = req.query.ship_name || null;
      const timeline = await getNavigationTimeline(shipName);
      res.json({ timeline, totalPoints: timeline.length });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/navigation/analysis', async (req, res) => {
    try {
      const routeId = req.query.route_id ? parseInt(req.query.route_id) : null;
      const shipName = req.query.ship_name || null;
      const analysis = await analyzeNavigation(routeId, shipName);
      res.json(analysis);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/navigation/compare', async (req, res) => {
    try {
      const { logs, historicalRouteId } = req.body;
      if (!historicalRouteId) { res.status(400).json({ error: '需要提供historicalRouteId' }); return; }
      const comparison = await compareRouteWithHistorical(logs || [], historicalRouteId);
      res.json(comparison);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get('/api/navigation/replay', async (req, res) => {
    try {
      const shipName = req.query.ship_name || null;
      const speed = parseFloat(req.query.speed) || 1;
      const timeline = await getNavigationTimeline(shipName);

      if (timeline.length === 0) {
        res.json({ points: [], totalDuration: 0, speed, message: '无回放数据' });
        return;
      }

      const startTime = new Date(timeline[0].timestamp).getTime();
      const endTime = new Date(timeline[timeline.length - 1].timestamp).getTime();
      const realDuration = (endTime - startTime) / 1000;
      const replayDuration = realDuration / speed;

      const points = timeline.map(pt => {
        const ptTime = new Date(pt.timestamp).getTime();
        const offset = (ptTime - startTime) / 1000;
        return {
          ...pt,
          replayOffset: parseFloat((offset / speed).toFixed(2)),
          progress: parseFloat(((ptTime - startTime) / (endTime - startTime)).toFixed(4))
        };
      });

      res.json({
        points,
        totalPoints: points.length,
        realDuration: parseFloat(realDuration.toFixed(1)),
        replayDuration: parseFloat(replayDuration.toFixed(1)),
        speed,
        startTime: timeline[0].timestamp,
        endTime: timeline[timeline.length - 1].timestamp,
        message: `共${points.length}个回放点，实际${realDuration.toFixed(0)}秒，回放${replayDuration.toFixed(0)}秒`
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
  });
}

startServer().catch(console.error);
