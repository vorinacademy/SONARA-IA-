import fs from 'fs';
import path from 'path';

async function testTestEndpoint() {
  try {
    const filePath = 'c:/Users/eumar/OneDrive/Desktop/VORIN Transcribe/uploads/documents/doc-1780454093526.pdf';
    const fileBuffer = fs.readFileSync(filePath);
    
    // Construct Form Data manually
    const formData = new FormData();
    const fileBlob = new Blob([fileBuffer], { type: 'application/pdf' });
    formData.append('file', fileBlob, 'doc-1780454093526.pdf');
    
    console.log('Sending test request to http://127.0.0.1:3001/api/briefings/test-pdf...');
    const res = await fetch('http://127.0.0.1:3001/api/briefings/test-pdf', {
      method: 'POST',
      body: formData
    });
    
    console.log('Response Status:', res.status);
    const body = await res.json();
    console.log('Response Body:', JSON.stringify(body, null, 2));
  } catch (err) {
    console.error('Test endpoint request error:', err);
  }
}

testTestEndpoint();
