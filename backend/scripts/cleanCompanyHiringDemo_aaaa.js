const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const path = require('path');
const baseDir = 'C:/office websires/Talentera/backend';
require(path.join(baseDir, 'node_modules/dotenv')).config({ path: path.join(baseDir, '.env') });
const mongoose = require(path.join(baseDir, 'node_modules/mongoose'));

const companyIdStr = '6b04159b87f821140f49e9c3';

async function cleanDemo() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 20000 });
  console.log('Connected to MongoDB Atlas...');
  const db = mongoose.connection.db;
  const companyId = new mongoose.Types.ObjectId(companyIdStr);

  // 1. Delete all Applications for this company
  const appRes = await db.collection('applications').deleteMany({ companyId });
  console.log(`✓ Deleted ${appRes.deletedCount} applications.`);

  // 2. Delete all HiringExams for this company
  const examRes = await db.collection('hiringexams').deleteMany({ companyId });
  console.log(`✓ Deleted ${examRes.deletedCount} hiring exams.`);

  // 3. Delete HiringSetups for this company
  const setupRes = await db.collection('hiringsetups').deleteMany({ companyId });
  console.log(`✓ Deleted ${setupRes.deletedCount} hiring setups.`);

  // 4. Delete Notifications for this company
  const notifRes = await db.collection('notifications').deleteMany({
    $or: [
      { recipientId: companyIdStr },
      { recipientId: companyId }
    ]
  });
  console.log(`✓ Deleted ${notifRes.deletedCount} notifications.`);

  // 5. Delete InterviewPipelines for this company if any
  const pipelineRes = await db.collection('interviewpipelines').deleteMany({
    $or: [
      { companyId: companyId },
      { company: companyId }
    ]
  });
  console.log(`✓ Deleted ${pipelineRes.deletedCount} interview pipelines.`);

  // 6. Reset Company's JD and Stage9 fields so it returns to "+ POST JD" state
  const company = await db.collection('companies').findOne({ _id: companyId });
  if (company) {
    const updatedCompletedStages = (company.completedStages || []).filter(s => s !== 'stage9');
    
    await db.collection('companies').updateOne(
      { _id: companyId },
      {
        $set: {
          jobId: null,
          jdPublished: false,
          completedStages: updatedCompletedStages
        },
        $unset: {
          stage9: 1
        }
      }
    );
    console.log('✓ Reset company jobId to null, jdPublished to false, and removed stage9.');
  }

  // 7. Verify final state
  const finalApps = await db.collection('applications').countDocuments({ companyId });
  const finalExams = await db.collection('hiringexams').countDocuments({ companyId });
  const finalSetups = await db.collection('hiringsetups').countDocuments({ companyId });
  const finalComp = await db.collection('companies').findOne({ _id: companyId });

  console.log('\n--- Verification ---');
  console.log('Company:', finalComp.companyName, `(${finalComp.email})`);
  console.log('Job ID:', finalComp.jobId);
  console.log('JD Published:', finalComp.jdPublished);
  console.log('Completed Stages:', finalComp.completedStages);
  console.log('Applications in pipeline:', finalApps);
  console.log('Hiring exams:', finalExams);
  console.log('Hiring setups:', finalSetups);

  await mongoose.disconnect();
  console.log('Done.');
}

cleanDemo().catch(err => {
  console.error('Error cleaning demo data:', err);
  process.exit(1);
});
