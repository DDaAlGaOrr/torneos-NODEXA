import express, { Express, Request, Response } from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import { router } from './routes';
import { errorHandler } from './middlewares/error.handler';
dotenv.config();

const app: Express = express();
const port = process.env.PORT || 3000;

// CORS_ORIGIN: orígenes permitidos separados por coma (p. ej. el dominio de Vercel). Sin definir, se acepta cualquiera.
const corsOrigins = (process.env.CORS_ORIGIN ?? '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors(corsOrigins.length ? { origin: corsOrigins } : undefined));
app.use(express.json()); 

app.get('/test', (req: Request, res: Response) => {
    res.json({
        message: '¡Hola, mundo desde Express y TypeScript!',
        status: 'success'
    });
});

app.use('/api', router);
app.use(errorHandler);

app.listen(port, () => {
    console.log(`[server]: El servidor está corriendo en http://localhost:${port}`);
});