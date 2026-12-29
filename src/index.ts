import 'dotenv/config';
import app from './account/app';

const port = Number(process.env.PORT || 7001);
if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
app.listen(port, () => console.log(`RumaRapi API listening on port ${port}`));
