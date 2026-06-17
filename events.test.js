const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../server-new.js');

const Event = require('../models/Event');
const User = require('../models/User');
const EventRegistration = require('../models/EventRegistration');
const Feedback = require('../models/Feedback');
jest.mock('../models/Event');
jest.mock('../models/User');
jest.mock('../models/EventRegistration');
jest.mock('../models/Feedback');

describe('Teste pentru API-ul de Evenimente', () => {
    const userId = '507f1f77bcf86cd799439011';
    const organizerId = '507f1f77bcf86cd799439012';
    const authHeader = `Bearer ${jwt.sign({ userId }, 'secret_key_change_this')}`;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('GET /api/events', () => {
        it('ar trebui sa returneze status 200 si lista de evenimente mock', async () => {
            const mockEvents = [
                { _id: '1', title: 'Test Event 1', status: 'approved' },
                { _id: '2', title: 'Test Event 2', status: 'approved' }
            ];

            // Simulăm ca funcția .find() urmată de .populate() și .sort() returnează `mockEvents`
            const mockFind = {
                populate: jest.fn().mockReturnThis(),
                sort: jest.fn().mockResolvedValue(mockEvents)
            };
            Event.find.mockReturnValue(mockFind);

            // Folosim supertest pentru a simula un request HTTP intern
            const response = await request(app).get('/api/events');

            expect(response.status).toBe(200);
            expect(response.body).toEqual(mockEvents);
            expect(Event.find).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved' }));
        });

        it('nu expune evenimente pending prin filtrul public', async () => {
            const mockFind = {
                populate: jest.fn().mockReturnThis(),
                sort: jest.fn().mockResolvedValue([])
            };
            Event.find.mockReturnValue(mockFind);

            const response = await request(app).get('/api/events?status=pending');

            expect(response.status).toBe(200);
            expect(Event.find).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved' }));
        });

        it('ar trebui sa returneze 500 daca exista o eroare', async () => {
            Event.find.mockImplementation(() => {
                throw new Error("DB Error");
            });

            const response = await request(app).get('/api/events');

            expect(response.status).toBe(500);
            expect(response.body.message).toBe("Error fetching events");
        });
    });

    describe('protectii si validari', () => {
        it('cere autentificare pentru detaliile unui eveniment exclusiv', async () => {
            const query = { populate: jest.fn() };
            query.populate
                .mockReturnValueOnce(query)
                .mockReturnValueOnce(query)
                .mockResolvedValueOnce({
                    _id: 'event-exclusive',
                    status: 'approved',
                    isLoggedInOnly: true,
                    organizer: { _id: organizerId }
                });
            Event.findById.mockReturnValue(query);

            const response = await request(app).get('/api/events/event-exclusive');

            expect(response.status).toBe(401);
            expect(response.body.message).toBe('Login is required to view this event');
        });

        it('respinge crearea cu data de final inainte de inceput', async () => {
            User.findById.mockResolvedValue({ role: 'admin' });

            const response = await request(app)
                .post('/api/events')
                .set('Authorization', authHeader)
                .send({
                    title: 'Invalid event',
                    description: 'Test',
                    category: 'workshop',
                    startDate: '2026-06-03T12:00:00',
                    endDate: '2026-06-03T11:00:00',
                    location: 'Test room',
                    participationMode: 'in-person'
                });

            expect(response.status).toBe(400);
            expect(response.body.message).toBe('End date must be after start date');
        });

        it('nu acorda din nou puncte unui participant deja prezent', async () => {
            const registration = { status: 'attended', attendance: true };
            Event.findById.mockResolvedValue({ organizer: { toString: () => organizerId } });
            User.findById.mockResolvedValue({ role: 'admin' });
            EventRegistration.findOne.mockResolvedValue(registration);

            const adminHeader = `Bearer ${jwt.sign({ userId: organizerId }, 'secret_key_change_this')}`;
            const response = await request(app)
                .put('/api/events/event-1/checkin')
                .set('Authorization', adminHeader)
                .send({ userId });

            expect(response.status).toBe(200);
            expect(response.body.alreadyCheckedIn).toBe(true);
            expect(registration.save).toBeUndefined();
            expect(User.findById).toHaveBeenCalledTimes(1);
        });

        it('editeaza un eveniment propriu cu date valide', async () => {
            const event = {
                organizer: { toString: () => organizerId },
                startDate: new Date('2026-06-03T11:00:00'),
                endDate: new Date('2026-06-03T12:00:00'),
                save: jest.fn().mockResolvedValue(undefined)
            };
            Event.findById.mockResolvedValue(event);
            User.findById.mockResolvedValue({ role: 'organizer' });
            const organizerHeader = `Bearer ${jwt.sign({ userId: organizerId }, 'secret_key_change_this')}`;

            const response = await request(app)
                .put('/api/events/event-1')
                .set('Authorization', organizerHeader)
                .send({
                    title: 'Updated event',
                    startDate: '2026-06-03T11:00:00',
                    endDate: '2026-06-03T12:30:00',
                    participationMode: 'hybrid'
                });

            expect(response.status).toBe(200);
            expect(event.participationMode).toBe('hybrid');
            expect(event.save).toHaveBeenCalled();
        });

        it('sterge un eveniment impreuna cu referintele asociate', async () => {
            Event.findById.mockResolvedValue({ organizer: { toString: () => organizerId } });
            Event.deleteOne.mockResolvedValue({ deletedCount: 1 });
            EventRegistration.deleteMany.mockResolvedValue({ deletedCount: 0 });
            Feedback.deleteMany.mockResolvedValue({ deletedCount: 0 });
            User.findById.mockResolvedValue({ role: 'organizer' });
            User.updateMany.mockResolvedValue({ modifiedCount: 1 });
            const organizerHeader = `Bearer ${jwt.sign({ userId: organizerId }, 'secret_key_change_this')}`;

            const response = await request(app)
                .delete('/api/events/event-1')
                .set('Authorization', organizerHeader);

            expect(response.status).toBe(200);
            expect(EventRegistration.deleteMany).toHaveBeenCalledWith({ event: 'event-1' });
            expect(Feedback.deleteMany).toHaveBeenCalledWith({ event: 'event-1' });
            expect(User.updateMany).toHaveBeenCalled();
            expect(Event.deleteOne).toHaveBeenCalledWith({ _id: 'event-1' });
        });
    });
});
