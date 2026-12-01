from django import forms

from .models import GuideProfile

REQUEST_FIELDS = ['license_number', 'license_issuer', 'experience_years', 'regions', 'about_guiding', 'payment_info']
# nakon odobrenja licenca se ne mijenja bez novog zahtjeva; ostalo organizator uređuje sam
EDITABLE_FIELDS = ['experience_years', 'regions', 'about_guiding', 'payment_info']


class OrganizerRequestForm(forms.ModelForm):
    class Meta:
        model = GuideProfile
        fields = REQUEST_FIELDS

    def clean_experience_years(self):
        v = self.cleaned_data['experience_years']
        if v > 70:
            raise forms.ValidationError('Najviše 70 godina.')
        return v

    def clean(self):
        d = super().clean()
        for f in ('license_number', 'license_issuer', 'regions', 'about_guiding', 'payment_info'):
            if isinstance(d.get(f), str):
                d[f] = d[f].strip()
        return d


class OrganizerEditForm(OrganizerRequestForm):
    class Meta(OrganizerRequestForm.Meta):
        fields = EDITABLE_FIELDS
