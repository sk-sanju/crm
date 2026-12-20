const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');

const coreAuthRouter = require('./routes/coreRoutes/coreAuth');
const coreApiRouter = require('./routes/coreRoutes/coreApi');
const coreDownloadRouter = require('./routes/coreRoutes/coreDownloadRouter');
const corePublicRouter = require('./routes/coreRoutes/corePublicRouter');
const adminAuth = require('./controllers/coreControllers/adminAuth');
const { requireDatabase } = require('./config/database');
const { createCorsOptions } = require('./config/cors');
const { parseTrustProxy } = require('./config/env');

const errorHandlers = require('./handlers/errorHandlers');
const erpApiRouter = require('./routes/appRoutes/appApi');

import type { Request, Response, NextFunction } from 'express';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

app.use(errorHandlers.requestContext);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(cors(createCorsOptions()));
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb', parameterLimit: 100 }));
app.use(compression());

// Here our API Routes
app.use('/api', coreAuthRouter);
app.use('/api', requireDatabase, adminAuth.isValidAuthToken, coreApiRouter);
app.use('/api', requireDatabase, adminAuth.isValidAuthToken, erpApiRouter);
app.use('/download', requireDatabase, coreDownloadRouter);
app.use(
  '/public',
  (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  corePublicRouter
);

app.use(errorHandlers.notFound);
app.use(errorHandlers.errorHandler);

module.exports = app;

export {};
