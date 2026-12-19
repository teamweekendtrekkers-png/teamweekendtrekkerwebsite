(function(){
  'use strict';
  const el=id=>document.getElementById(id);
  const money=n=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  let config=null,started=false,reported=false,saving=false,selectionReady=false;
  const mode=()=>document.querySelector('input[name="bookingPaymentMode"]:checked')?.value||'confirmation';
  window.paymentCopyMessage=()=>mode()==='direct'?'UPI ID copied. Submit your transaction ID after paying; verification remains pending.':'UPI ID copied. Pay only after our team confirms availability and the amount.';
  function dateKey(){return TripDateUtils.parseTripDateRange(getDateFromURL())?.key||'';}
  function valid(){const trip=tripsData[getTripFromURL()];return trip&&TripTravellers.valid(trip,Number(new URLSearchParams(location.search).get('people')||1))&&TripDecision.matchingDeparture(trip,getDateFromURL())!==null;}
  function amount(){return PaymentOptions.amounts(window.bookingData.total,document.querySelector('input[name="paymentType"]:checked')?.value||'half');}
  function contactLink(payment){
    const b=window.bookingData,ref=b.bookingReference?' Reference: '+b.bookingReference+'.':'';
    const text=payment?`Hi! Please verify my UPI payment for ${b.trip}, ${b.date}, ${b.people} traveller(s).${ref} Amount reported: ${money(amount().due)}. Transaction ID: ${el('transactionReference').value.trim()||'I will share it here'}. I will attach my payment screenshot. Payment and availability verification are pending.`
      :`Hi! I would like to request ${b.trip}, ${b.date}, ${b.people} traveller(s).${ref} Please confirm availability and the payable amount before I pay.`;
    return 'https://wa.me/917019235581?text='+encodeURIComponent(text);
  }
  function bookingDetailsLink(){
    const b=window.bookingData,report=b.paymentReport;
    const lines=['Hi! Here are my submitted booking details:',
      'Name: '+el('fullName').value.trim(), 'Phone: '+el('phone').value.trim(),
      'Trip: '+b.trip,'Departure: '+b.date,'Travellers: '+b.people,
      'Trip total: '+money(b.total),
      'Payment choice: '+(report?'Direct UPI payment':'Pay after team confirmation'),
      ...(b.bookingReference?['Booking reference: '+b.bookingReference]:[]),
      ...(b.coupon?['Coupon: '+b.coupon]:[]),
      ...(report?['Amount reported: '+money(report.amount),'Transaction ID: '+report.transactionId,'Please verify my payment and availability. I will attach my receipt.']:['Please confirm availability and the amount before I pay.'])];
    return 'https://wa.me/917019235581?text='+encodeURIComponent(lines.join('\n'));
  }
  function updateChecklist(){
    const list=el('paymentChecklist');
    if(!list)return;
    list.hidden=mode()!=='direct';
    const current=reported?3:el('paymentSent').checked?3:el('transactionReference').value.trim()?3:2;
    list.querySelectorAll('[data-payment-step]').forEach(item=>{
      const step=Number(item.dataset.paymentStep);
      item.dataset.state=step<current?'complete':step===current?'current':'next';
      if(step===current)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
    });
    list.lastElementChild.textContent=reported?'Details submitted':'Submit details';
  }
  function render(){
    if(!config||!window.bookingData)return;
    const p=PaymentOptions.normalize(config.payment),allowed=PaymentOptions.allowed(p,getTripFromURL(),dateKey());
    const radios=[...document.querySelectorAll('input[name="bookingPaymentMode"]')];
    const selector=document.querySelector('.payment-mode-selector');selector.classList.toggle('single-payment-method',allowed.length===1);selector.querySelector('legend').textContent=allowed.length===1?'Payment method':'How would you like to book?';
    const previous=mode();
    if(!started&&!selectionReady){radios.find(r=>r.value===allowed[0]).checked=true;}
    selectionReady=true;
    if(!allowed.includes(mode()))radios.find(r=>r.value===allowed[0]).checked=true;
    for(const r of radios){r.disabled=started||!allowed.includes(r.value);r.hidden=allowed.length===1;r.closest('label').hidden=!allowed.includes(r.value);}
    el('paymentModeNotice').textContent=allowed.includes('direct')?'Pay by scanning the QR or copying the UPI ID. Our team verifies payments manually.':'For this departure, our team confirms availability and the amount before payment.';
    if(started&&previous==='direct'&&!allowed.includes('direct')&&!reported){
      el('paymentSection').style.display='none';el('bookingIssue').hidden=false;
      el('bookingIssue').textContent='Direct payment is no longer offered for this departure. Return to your details to send a booking request.';
      el('editPaymentDetails').hidden=false;
    }
    const direct=mode()==='direct';
    const journey=el('bookingJourney'),step=direct?(reported?3:started?2:1):(started?2:1);
    if(journey){
      journey.hidden=false;
      const labels=direct?['Traveller details','UPI payment','Team verification']:['Traveller details','Team confirmation','Payment'];
      journey.querySelectorAll('[data-booking-step]').forEach((item,index)=>{
        item.querySelector('strong').textContent=labels[index];
        item.dataset.state=index+1===step?'current':index+1<step?'done':'next';
        if(index+1===step)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');
      });
      const message=direct?(reported?'Payment details received. Our team still needs to verify payment and availability.':started?'Check your trip and amount, pay via UPI, then submit your transaction ID.':'Enter your contact details to continue to UPI payment.')
        :started?'Request received. Wait for our team to confirm availability and the amount before paying.':'Send your details so our team can confirm availability before payment.';
      if(el('bookingJourneyMessage').textContent!==message)el('bookingJourneyMessage').textContent=message;
    }
    el('submitSuccess').hidden=started&&!reported&&direct;
    el('checkoutForm').closest('.checkout-card').classList.toggle('contact-details-saved',started&&!reported&&direct);
    const context=el('paymentTripContext');
    if(context)context.textContent=window.bookingData.trip+' · '+window.bookingData.date+' · '+window.bookingData.people+' traveller(s) · Trip total '+money(window.bookingData.total);
    document.querySelector('.summary-note p').textContent=direct?'Pay using the QR or UPI ID, then submit your transaction ID. Our team verifies payment and availability.':'Submit your request. Our team will confirm availability before you pay.';
    if(!started)el('requestStatus').textContent=direct?'Payment verification after submission':'Availability checked after submission';
    if(!started)el('submitDetailsBtn').innerHTML=direct?'Continue to payment':'Send Booking Request';
    document.querySelector('.submit-note').textContent=direct?'Your place is confirmed after our team verifies payment and availability.':'Our team will confirm availability before you pay.';
    updateChecklist();
    el('paymentHeading').textContent=reported?'Payment verification pending':direct?'Pay directly via UPI':'Pay after availability is confirmed';
    const reminder=reported?'Your transaction details were submitted. Share your receipt on WhatsApp. Please wait for our team to verify payment and availability.':direct?'After paying, submit your transaction ID below. Our team must verify payment and availability before confirming your place.':'Please wait for our team to confirm availability and your payable amount before paying.';
    document.querySelectorAll('#paymentSection .payment-reminder, #requestReceived .payment-reminder').forEach(n=>n.textContent=reminder);
    el('paymentInstructions').textContent=p.instructions;
    el('paymentInstructions').hidden=!p.instructions;
    const tripTotal=el('paymentTripTotal');if(tripTotal)tripTotal.textContent=money(window.bookingData.total);
    el('paymentDue').textContent=money(amount().due);el('paymentBalance').textContent=money(amount().balance);
    el('remainingAmount').textContent=amount().balance.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
    el('paymentNote').hidden=true;
    el('halfPayAmount').textContent=money(PaymentOptions.amounts(window.bookingData.total,'half').due);
    el('fullPayAmount').textContent=money(window.bookingData.total);
    el('paymentQrSection').hidden=reported||!(p.showQr&&p.qrImage);
    if(p.showQr&&p.qrImage&&el('paymentQrImage').getAttribute('src')!==p.qrImage){
      el('qrLoadFeedback').hidden=true;el('paymentQrImage').hidden=false;el('paymentQrImage').src=p.qrImage;
    }
    el('paymentReportSection').hidden=reported;
    if(el('jumpToPaymentReport'))el('jumpToPaymentReport').hidden=reported;
    document.querySelectorAll('#paymentSection .upi-buttons,#paymentSection .payment-type-selector,#requestReceived #popupCopyUpi').forEach(n=>n.hidden=reported);
    const upi=p.upiId||(Array.isArray(p.profiles)?'':window.TravelSecurity?.getUPI?.()||'');
    el('paymentUpiValue').textContent=upi||'Ask our team for the current UPI ID.';
    el('receiverName').textContent=p.receiverName||'';
    el('receiverLine').hidden=!p.receiverName;
    el('copyPaymentUpi').disabled=!upi;
    const launch = el('mobileUpiAction');
    launch.hidden = !(direct && started && !reported && !saving && p.receiverName && p.upiId && amount().due>0 && /Android|iPhone|iPad/i.test(navigator.userAgent));
    el('openUpi').textContent='Pay '+money(amount().due)+' to '+p.receiverName+' via UPI';
    el('downloadPaymentQr').href=p.qrImage||'#';
    el('downloadPaymentQr').hidden=!(p.showQr&&p.qrImage);
    el('downloadPaymentQr').download='payment-qr.'+(p.qrImage.split('.').pop()||'png');
    el('changeBooking').disabled=reported||!!window.bookingData.bookingReference;
    const usable=!!upi||!!(p.showQr&&p.qrImage);
    el('reportPaymentBtn').disabled=reported||!usable;
    if(!usable)el('paymentFeedback').textContent='Payment details are unavailable. Please contact our team before paying.';
    el('reportPaymentBtn').textContent=direct?'Submit payment details for verification':'I’ve paid — share details on WhatsApp';
    el('paymentScreenshotLink').href=contactLink(true);
    el('paymentScreenshotLink').hidden=!reported;
    el('transactionReference').disabled=reported;
    const screenshot=document.querySelector('.upi-instructions a');if(screenshot)screenshot.href=contactLink(true);
  }
  window.refreshPaymentOptions=function(value){config=value;render();};
  window.preparePaymentSubmission=async function(){
    if(mode()!=='direct')return true;
    if(!valid()){el('bookingIssue').hidden=false;el('bookingIssue').textContent='This departure is no longer accepting bookings. Please contact us on WhatsApp.';return false;}
    if(!window.notifyCheckoutStarted || !await window.notifyCheckoutStarted())return false;
    started=true;el('checkoutForm').style.display='none';el('submitSuccess').style.display='block';
    el('submitSuccess').querySelector('h3').textContent='Ready to pay directly';
    el('submitSuccess').querySelector('p').textContent='Your payment has not been submitted or verified. Pay the amount shown, then share your transaction ID below.';
    el('paymentSection').style.display='block';el('editPaymentDetails').hidden=false;
    if(matchMedia('(max-width:767px)').matches){const summary=document.querySelector('.mobile-trip-summary');if(summary)summary.open=false;}
    render();el('paymentSection').scrollIntoView({behavior:'smooth',block:'start'});return false;
  };
  window.renderPaymentResult=function(){
    started=true;
    const direct=mode()==='direct',title=direct?'Payment details submitted':'Booking request received';
    if(direct)reported=true;
    const description=direct?'Payment verification pending. Our team will verify your transaction and availability before confirming your booking.':'Our team will confirm availability and the payable amount. Please wait for confirmation before paying.';
    for(const id of ['submitSuccess','requestReceived']){
      el(id).querySelector('h3,h2').textContent=title;el(id).querySelector('p').textContent=description;
    }
    el('requestStatus').textContent=direct?'Payment verification pending':'Availability confirmation pending';
    document.querySelectorAll('[data-send-booking-details]').forEach(link=>{link.href=bookingDetailsLink();link.hidden=false;});
    el('paymentScreenshotLink').href=contactLink(true);
    render();
  };
  async function beforePayment(){
    const intended=mode();
    try{await window.refreshCheckoutCommerce();}catch{el('paymentFeedback').textContent='Unable to check payment settings. Please retry or contact us on WhatsApp.';return false;}
    if(!valid()){el('paymentSection').style.display='none';el('bookingIssue').hidden=false;el('bookingIssue').textContent='This departure has closed. Please contact us on WhatsApp before paying.';return false;}
    if(intended==='direct'&&(mode()!=='direct'||!PaymentOptions.allowed(config.payment,getTripFromURL(),dateKey()).includes('direct'))){el('paymentFeedback').textContent='Direct payment is no longer offered. Contact our team before paying.';return false;}
    return true;
  }
  document.addEventListener('DOMContentLoaded',()=>{
    el('openUpi').addEventListener('click', async () => {
      const button = el('openUpi');
      if(button.disabled || el('mobileUpiAction').hidden) return;
      button.disabled=true;
      const paymentTarget=()=>JSON.stringify([config.payment.upiId,config.payment.receiverName,amount().due]);
      const previous=paymentTarget();
      try {
        if(!await beforePayment() || reported || saving || !started || mode()!=='direct') return;
        render();
        if(previous!==paymentTarget() || el('mobileUpiAction').hidden){
          el('paymentFeedback').textContent='Payment details changed. Review the recipient and amount again.';
          return;
        }
        const {upiId,receiverName}=config.payment;
        const params=new URLSearchParams({pa:upiId,pn:receiverName,am:amount().due.toFixed(2),cu:'INR'});
        document.dispatchEvent(new Event('upi-launch'));
        location.href='upi://pay?'+params.toString().replace(/\+/g,'%20');
      } finally {button.disabled=false;}
    });
    el('paymentSent').addEventListener('change',updateChecklist);
    document.querySelectorAll('input[name="bookingPaymentMode"],input[name="paymentType"]').forEach(r=>r.addEventListener('change',render));
    el('paymentQrImage').addEventListener('error',()=>{el('paymentQrImage').hidden=true;el('qrLoadFeedback').hidden=false;});
    el('editPaymentDetails').addEventListener('click',()=>{if(reported)return;started=false;window.bookingData.paymentReport=null;el('checkoutForm').style.display='block';el('submitSuccess').style.display='none';el('paymentSection').style.display='none';el('editPaymentDetails').hidden=true;el('bookingIssue').hidden=true;render();});
    el('transactionReference').addEventListener('input',()=>{updateChecklist();el('paymentScreenshotLink').href=contactLink(true);});
    el('reportPaymentBtn').addEventListener('click',async()=>{
      if(saving||reported)return;
      const ref=el('transactionReference').value.trim();
      if(!/^[a-zA-Z0-9-]{6,40}$/.test(ref)){el('paymentReportFeedback').textContent='Enter the transaction ID from your UPI receipt (6–40 letters or numbers).';el('transactionReference').focus();return;}
      if(!el('paymentSent').checked){el('paymentReportFeedback').textContent='Confirm that you have made the payment before submitting.';return;}
      saving=true;el('reportPaymentBtn').disabled=true;
      try{
        const reportedAmount=amount().due;
        const {activeProfileId,upiId,qrImage}=config.payment;
        if(!await beforePayment())return;
        if(activeProfileId!==config.payment.activeProfileId||upiId!==config.payment.upiId||qrImage!==config.payment.qrImage){
          el('paymentReportFeedback').textContent='The payment account changed. Do not pay again. Send your receipt on WhatsApp for review.';
          el('paymentScreenshotLink').hidden=false;
          return;
        }
        if(reportedAmount!==amount().due){el('paymentReportFeedback').textContent='The payable amount changed. Share the amount you actually paid and your receipt on WhatsApp for team review.';el('paymentScreenshotLink').hidden=false;return;}
        if(mode()!=='direct'){el('paymentReportFeedback').textContent='Share your transaction ID and payment screenshot on WhatsApp. Verification remains pending.';el('paymentScreenshotLink').hidden=false;return;}
        window.bookingData.paymentReport={mode:'direct',accountId:activeProfileId,type:window.selectedPaymentType||'half',amount:amount().due,transactionId:ref};
        const previous=window.bookingData.bookingReference;
        await window.submitPaymentReport();
        // Booking service sets the reference only after the request is accepted.
        if(window.bookingData.bookingReference && window.bookingData.bookingReference!==previous || window.legacyPaymentAccepted===true){
          reported=true;el('paymentReportFeedback').textContent='Payment details received. Payment and seat confirmation are pending.';el('editPaymentDetails').hidden=true;render();
        }else{el('paymentReportFeedback').textContent='Your payment report was not saved. Retry or share your transaction ID on WhatsApp.';el('paymentScreenshotLink').hidden=false;}
      }finally{saving=false;el('reportPaymentBtn').disabled=reported;}
    });
    window.resetPaymentForBookingChange=()=>{
      if(reported||saving||window.bookingData.bookingReference)return false;
      started=false;window.bookingData.paymentReport=null;
      el('transactionReference').value='';el('paymentSent').checked=false;
      el('checkoutForm').style.display='block';el('submitSuccess').style.display='none';
      el('paymentSection').style.display='none';el('editPaymentDetails').hidden=true;
      return true;
    };
  });
}());
