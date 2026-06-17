import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { readDb, writeDb } from './src/db.js';
import { Keo } from './src/types.js';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get('/api/users', (req, res) => {
    try {
      const db = readDb();
      res.json(db.users);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch users' });
    }
  });

  app.get('/api/keos', (req, res) => {
    const { userId, role } = req.query;
    try {
      const db = readDb();
      let keos = db.keos;

      if (userId && role) {
        const uid = Number(userId);
        keos = keos.filter(k => {
          if (k.status === 'Utkast') {
            return k.sender_id === uid;
          }
          return k.sender_id === uid || k.receiver_id === uid;
        });
      }
      
      // Join users
      const joinedKeos = keos.map(k => {
        const sender = db.users.find(u => u.id === k.sender_id);
        const receiver = db.users.find(u => u.id === k.receiver_id);
        return {
          ...k,
          sender_name: sender?.name,
          sender_role: sender?.role,
          receiver_name: receiver?.name,
          receiver_role: receiver?.role
        };
      });

      // Sort by created_at DESC
      joinedKeos.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      res.json(joinedKeos);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to fetch KEOs' });
    }
  });

  app.post('/api/keos', (req, res) => {
    const { sender_id, receiver_id, title, reference, price, time_days, description, parent_keo_id, markup_percent, extra_costs, discipline, calculation_lines, status } = req.body;
    try {
      const db = readDb();
      const senderUser = db.users.find(u => u.id === Number(sender_id));
      const senderName = senderUser ? senderUser.name : 'Ukjent';
      const senderRole = senderUser ? senderUser.role : 'UE';
      
      // Check if there is an existing active child KEO (under treatment) for this parent_keo_id
      let existingChildIndex = -1;
      if (parent_keo_id) {
        const pId = Number(parent_keo_id);
        existingChildIndex = db.keos.findIndex(k => k.parent_keo_id === pId && (k.status === 'Innsendt' || k.status === 'Under behandling'));
      }

      if (existingChildIndex !== -1) {
        // Update existing child KEO in place instead of creating a duplicate row
        db.keos[existingChildIndex].price = Number(price);
        db.keos[existingChildIndex].time_days = Number(time_days);
        db.keos[existingChildIndex].title = title;
        db.keos[existingChildIndex].reference = reference;
        db.keos[existingChildIndex].description = description;
        db.keos[existingChildIndex].markup_percent = Number(markup_percent || 0);
        db.keos[existingChildIndex].extra_costs = Number(extra_costs || 0);
        db.keos[existingChildIndex].discipline = discipline || 'Annet';
        db.keos[existingChildIndex].calculation_lines = calculation_lines || [];
        db.keos[existingChildIndex].updated_at = new Date().toISOString();

        if (!db.keos[existingChildIndex].history) db.keos[existingChildIndex].history = [];
        db.keos[existingChildIndex].history.push({
          timestamp: new Date().toISOString(),
          user_id: Number(sender_id),
          user_name: senderName,
          user_role: senderRole,
          action: 'Oppdatert og videresendt til Byggherre',
          comment: `Totalsum revidert til ${new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(price)}`
        });

        // Also add a history entry on the parent KEO!
        const parentIndex = db.keos.findIndex(k => k.id === Number(parent_keo_id));
        if (parentIndex !== -1) {
          if (!db.keos[parentIndex].history) db.keos[parentIndex].history = [];
          db.keos[parentIndex].history.push({
            timestamp: new Date().toISOString(),
            user_id: Number(sender_id),
            user_name: senderName,
            user_role: senderRole,
            action: 'Videresendt til Byggherre',
            comment: `Justert med påslag og egne ytelser. Totalsum videresendt: ${new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(price)}`
          });
        }

        writeDb(db);
        return res.json({ id: db.keos[existingChildIndex].id });
      }

      const newId = db.keos.length > 0 ? Math.max(...db.keos.map(k => k.id)) + 1 : 1;
      
      const newKeo: Keo = {
        id: newId,
        sender_id: Number(sender_id),
        receiver_id: Number(receiver_id),
        title,
        reference,
        price: Number(price),
        time_days: Number(time_days),
        description,
        status: status || 'Utkast',
        parent_keo_id: parent_keo_id ? Number(parent_keo_id) : undefined,
        markup_percent: Number(markup_percent || 0),
        extra_costs: Number(extra_costs || 0),
        discipline: discipline || 'Annet',
        calculation_lines: calculation_lines || [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        history: [
          {
            timestamp: new Date().toISOString(),
            user_id: Number(sender_id),
            user_name: senderName,
            user_role: senderRole,
            action: status === 'Innsendt'
              ? (senderRole === 'BH' ? 'Endringspålegg utstedt' : 'Sendt inn til behandling')
              : 'Opprettet som utkast',
            comment: status === 'Innsendt'
              ? `Sendt til ${receiver_id === 3 ? 'Hovedentreprenør AS' : receiver_id === 4 ? 'Statens Bygg' : 'behandling'}`
              : 'Kladd opprettet og lagret'
          }
        ]
      };

      // If this is a child KEO, add a history entry on the parent KEO too!
      if (parent_keo_id) {
        const parentIndex = db.keos.findIndex(k => k.id === Number(parent_keo_id));
        if (parentIndex !== -1) {
          if (!db.keos[parentIndex].history) db.keos[parentIndex].history = [];
          db.keos[parentIndex].history.push({
            timestamp: new Date().toISOString(),
            user_id: Number(sender_id),
            user_name: senderName,
            user_role: senderRole,
            action: 'Videresendt til Byggherre',
            comment: `Totalsum videresendt: ${new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(price)}`
          });
        }
      }

      db.keos.push(newKeo);
      writeDb(db);

      res.json({ id: newId });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to create KEO' });
    }
  });

  app.patch('/api/keos/:id/status', (req, res) => {
    const { id } = req.params;
    const { status, price, markup_percent, extra_costs, calculation_lines, userId } = req.body;
    try {
      const db = readDb();
      const keoId = Number(id);
      const keoIndex = db.keos.findIndex(k => k.id === keoId);
      
      if (keoIndex === -1) {
        return res.status(404).json({ error: 'KEO not found' });
      }

      const activeUserId = userId ? Number(userId) : db.keos[keoIndex].receiver_id;
      const activeUser = db.users.find(u => u.id === activeUserId);
      const activeName = activeUser ? activeUser.name : 'Ukjent';
      const activeRole = activeUser ? activeUser.role : 'UE';

      const oldStatus = db.keos[keoIndex].status;

      if (status !== undefined) db.keos[keoIndex].status = status;
      if (price !== undefined) db.keos[keoIndex].price = Number(price);
      if (markup_percent !== undefined) db.keos[keoIndex].markup_percent = Number(markup_percent);
      if (extra_costs !== undefined) db.keos[keoIndex].extra_costs = Number(extra_costs);
      if (calculation_lines !== undefined) db.keos[keoIndex].calculation_lines = calculation_lines;
      
      db.keos[keoIndex].updated_at = new Date().toISOString();

      // Determine action and comment for history
      let actionText = '';
      let commentText = '';

      if (status === 'Innsendt') {
        actionText = 'Sendt inn til behandling';
        commentText = `Sendt til ${db.keos[keoIndex].receiver_id === 3 ? 'Hovedentreprenør AS' : 'Statens Bygg'}`;
      } else if (status === 'Under behandling') {
        const hasBeenForwarded = db.keos.some(k => k.parent_keo_id === keoId);
        if (hasBeenForwarded) {
          // Vi har allerede logget videresendingshendelsen, så vi unngår duplisering
          actionText = '';
          commentText = '';
        } else {
          actionText = 'Tatt under behandling';
          commentText = `Saken vurderes av ${activeName} (${activeUser?.company || ''})`;
        }
      } else if (status === 'Godkjent') {
        actionText = 'Vedtak: Godkjent';
        const formattedPrice = new Intl.NumberFormat('no-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(db.keos[keoIndex].price);
        commentText = `Godkjent av ${activeName} med totalsum ${formattedPrice}`;
      } else if (status === 'Avslått') {
        actionText = 'Vedtak: Avslått';
        commentText = `Avvist helt av ${activeName} (${activeUser?.company || ''})`;
      } else if (status === 'Omstridt') {
        if (oldStatus === 'Avslått') {
          if (activeUserId === db.keos[keoIndex].sender_id) {
            actionText = 'Iverksatt under protest (Omstridt)';
            commentText = `Entreprenøren iverksetter arbeidet under protest (hoppeplikt etter NS 8407 / 8417). Økonomisk tvist utsettes til sluttoppgjøret.`;
          } else {
            actionText = 'Krevd utført under hoppeplikt (Omstridt)';
            commentText = `Kravet ble avvist, men utførelse kreves i henhold til hoppeplikten (NS 8407 / 8417). Oppgjør avklares senere.`;
          }
        } else {
          actionText = 'Avvist pris, men krevd utført (Omstridt)';
          commentText = `Prisen avvises, men arbeidet kreves utført under hoppeplikten (NS 8407 / 8417). Tvisten tas i etterkant.`;
        }
      }

      if (actionText) {
        if (!db.keos[keoIndex].history) db.keos[keoIndex].history = [];
        db.keos[keoIndex].history.push({
          timestamp: new Date().toISOString(),
          user_id: activeUserId,
          user_name: activeName,
          user_role: activeRole,
          action: actionText,
          comment: commentText
        });
      }

      // If status is 'Godkjent', check if it has a parent and approve it too
      if (status === 'Godkjent' && db.keos[keoIndex].parent_keo_id) {
        const parentId = db.keos[keoIndex].parent_keo_id;
        const parentIndex = db.keos.findIndex(k => k.id === parentId);
        if (parentIndex !== -1) {
          db.keos[parentIndex].status = 'Godkjent';
          db.keos[parentIndex].updated_at = new Date().toISOString();
          
          if (!db.keos[parentIndex].history) db.keos[parentIndex].history = [];
          db.keos[parentIndex].history.push({
            timestamp: new Date().toISOString(),
            user_id: activeUserId,
            user_name: activeName,
            user_role: activeRole,
            action: 'Automatisk godkjent',
            comment: `Godkjent som følge av byggherrens vedtak på videresendt krav (EO-${db.keos[keoIndex].id})`
          });
        }
      }

      // If status is 'Avslått', check if it has a parent and reject it too
      if (status === 'Avslått' && db.keos[keoIndex].parent_keo_id) {
        const parentId = db.keos[keoIndex].parent_keo_id;
        const parentIndex = db.keos.findIndex(k => k.id === parentId);
        if (parentIndex !== -1) {
          db.keos[parentIndex].status = 'Avslått';
          db.keos[parentIndex].updated_at = new Date().toISOString();

          if (!db.keos[parentIndex].history) db.keos[parentIndex].history = [];
          db.keos[parentIndex].history.push({
            timestamp: new Date().toISOString(),
            user_id: activeUserId,
            user_name: activeName,
            user_role: activeRole,
            action: 'Automatisk avslått',
            comment: `Avslått som følge av byggherrens vedtak på videresendt krav (EO-${db.keos[keoIndex].id})`
          });
        }
      }

      // If status is 'Omstridt', check if it has a parent and dispute it too
      if (status === 'Omstridt' && db.keos[keoIndex].parent_keo_id) {
        const parentId = db.keos[keoIndex].parent_keo_id;
        const parentIndex = db.keos.findIndex(k => k.id === parentId);
        if (parentIndex !== -1) {
          db.keos[parentIndex].status = 'Omstridt';
          db.keos[parentIndex].updated_at = new Date().toISOString();

          if (!db.keos[parentIndex].history) db.keos[parentIndex].history = [];
          db.keos[parentIndex].history.push({
            timestamp: new Date().toISOString(),
            user_id: activeUserId,
            user_name: activeName,
            user_role: activeRole,
            action: 'Automatisk markert som omstridt',
            comment: `Omstridt/hoppeplikt utløst på bakgrunn av vedtak på videresendt krav (EO-${db.keos[keoIndex].id})`
          });
        }
      }

      // If a parent KEO is approved, rejected, or disputed, propagate that status to all its child KEOs
      if (status === 'Godkjent' || status === 'Avslått' || status === 'Omstridt') {
        db.keos.forEach((k, idx) => {
          if (k.parent_keo_id === keoId) {
            db.keos[idx].status = status;
            db.keos[idx].updated_at = new Date().toISOString();

            if (!db.keos[idx].history) db.keos[idx].history = [];
            db.keos[idx].history.push({
              timestamp: new Date().toISOString(),
              user_id: activeUserId,
              user_name: activeName,
              user_role: activeRole,
              action: `Automatisk ${status.toLowerCase()}`,
              comment: `Synkronisert status fra hovedkrav (EO-${keoId})`
            });
          }
        });
      }

      writeDb(db);
      res.json({ success: true });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to update KEO status' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
