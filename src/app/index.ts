import { Router } from 'express';
import auth from './auth';
import bookings from './bookings';
import categories from './categories';
import contact from './contact';
import conversations from './conversations';
import inquiries from './inquiries';
import listings from './listings';
import locations from './locations';
import media from './media';
import payments from './payments';
import providers from './providers';
import quotations from './quotations';
import reviews from './reviews';
import services from './services';
import users from './users';

const router = Router();

// A domain router can own both public and role-specific paths.
router.use(auth);
router.use(bookings);
router.use(categories);
router.use(contact);
router.use(conversations);
router.use(inquiries);
router.use(listings);
router.use(locations);
router.use(payments);
router.use(providers);
router.use(quotations);
router.use(reviews);
router.use(services);
router.use('/users', users);
router.use('/media', media);

export default router;
